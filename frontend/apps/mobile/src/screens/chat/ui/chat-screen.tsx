import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import { getRequestErrorMessageKey, useGenerationJob } from '@/entities/generation';
import {
  appendChatMessage,
  createChatThread,
  markChatThreadAwaiting,
  updateChatThreadDraft,
  useThreadSelection,
  useThreadSelectionStore,
} from '@/features/chat-thread';
import {
  GENERATION_SOURCE,
  MOTION,
  ROUTE_PARAM,
  SCREEN_TOP_GAP,
  TOPIC_LENGTH,
  type GenerationSource,
} from '@/shared/config';
import {
  CHAT_MESSAGE_KIND,
  CHAT_NOTICE,
  CHAT_THREAD_STATUS,
  type ChatMessageRow,
} from '@/shared/db';
import { describeError } from '@/shared/api';
import { Button, Screen } from '@/shared/ui';

import { createDefaultDraft, toThreadTitle } from '../model/chat-defaults';
import { usePlanNavigation } from '../model/use-plan-navigation';
import { appendInstruction } from '../model/chat-instructions';
import { canSubmitComposer, resolveComposerRoute } from '../model/composer-route';
import { useChatAttach } from '../model/use-chat-attach';
import { useChatSession } from '../model/use-chat-session';
import { usePullNewChat } from '../model/use-pull-new-chat';
import { useSwipeHistory } from '../model/use-swipe-history';
import { ChatComposer } from './chat-composer';
import { UrlSheet } from './url-sheet';
import { ChatEmptyState } from './chat-empty-state';
import { ChatHeader } from './chat-header';
import { ChatMessage } from './chat-message';
import { JobSection } from './job-section';
import { PullNewChat } from './pull-new-chat';

const EMPTY_THREAD_KEY = 'empty';
const SWAP_OFFSET = 16;

const swapEntering = FadeIn.duration(MOTION.CHAT_SWAP_MS)
  .withInitialValues({ opacity: 0, transform: [{ translateY: SWAP_OFFSET }] })
  .reduceMotion(ReduceMotion.System);

const ATTACH_STEP = {
  NONE: 'none',
  URL: 'url',
} as const;

type AttachStep = (typeof ATTACH_STEP)[keyof typeof ATTACH_STEP];

export const ChatScreen = () => {
  const { t } = useTranslation('chat');
  const { t: tErrors } = useTranslation('errors');
  const router = useRouter();
  const scrollRef = useRef<Animated.ScrollView>(null);
  const [attachStep, setAttachStep] = useState<AttachStep>(ATTACH_STEP.NONE);
  const params = useLocalSearchParams<{ threadId?: string }>();
  const requestedThreadId = params[ROUTE_PARAM.THREAD_ID];
  const { threadId, hasThreads, selectThread, startNewChat } =
    useThreadSelection(requestedThreadId);

  useEffect(() => {
    if (requestedThreadId !== undefined) {
      router.setParams({ [ROUTE_PARAM.THREAD_ID]: undefined });
    }
  }, [requestedThreadId, router]);
  const session = useChatSession(threadId);
  const { thread } = session;

  const jobId = thread?.jobId ?? null;
  const isWatching = jobId !== null && thread?.status === CHAT_THREAD_STATUS.BUILDING;
  const { data: job } = useGenerationJob(jobId ?? '', isWatching);

  const handleAttached = useCallback(
    (createdId: string) => {
      setAttachStep(ATTACH_STEP.NONE);
      selectThread(createdId);
    },
    [selectThread],
  );

  const attach = useChatAttach(handleAttached);
  const { attachFile, attachRoute, clearStaged, commitStaged, reset: resetAttach } = attach;
  const staged = attach.staged;

  const attachErrorMessage =
    attach.error === null ? null : tErrors(getRequestErrorMessageKey(describeError(attach.error)));

  const closeAttach = useCallback(() => {
    setAttachStep(ATTACH_STEP.NONE);
  }, []);

  const chooseSource = useCallback(
    (source: GenerationSource) => {
      resetAttach();

      if (source === GENERATION_SOURCE.ARTICLE) {
        setAttachStep(ATTACH_STEP.URL);
        return;
      }

      attachFile(source);
    },
    [attachFile, resetAttach],
  );

  const confirmUrl = useCallback(
    (url: string) => {
      const route = resolveComposerRoute(url);

      if (route === null) {
        return;
      }

      setAttachStep(ATTACH_STEP.NONE);
      attachRoute(route);
    },
    [attachRoute],
  );

  const openHistory = useThreadSelectionStore((state) => state.openHistory);
  const { openNoteTypes, openDeckLanguage } = usePlanNavigation(thread);

  const startTopicThread = useCallback(
    (topic: string) => {
      const createdId = createChatThread({
        title: toThreadTitle(topic),
        draft: { ...createDefaultDraft(), topic },
        status: CHAT_THREAD_STATUS.AWAITING_CONFIRMATION,
      });

      appendChatMessage(createdId, { kind: CHAT_MESSAGE_KIND.USER_TEXT, text: topic });
      appendChatMessage(createdId, {
        kind: CHAT_MESSAGE_KIND.ASSISTANT_NOTICE,
        notice: CHAT_NOTICE.PLAN_INTRO,
      });
      appendChatMessage(createdId, { kind: CHAT_MESSAGE_KIND.PLAN });

      selectThread(createdId);
    },
    [selectThread],
  );

  const send = useCallback(
    (text: string): boolean => {
      if (staged !== null) {
        return commitStaged(text);
      }

      if (thread !== undefined) {
        if (text.length < TOPIC_LENGTH.MIN) {
          return false;
        }

        appendChatMessage(thread.id, { kind: CHAT_MESSAGE_KIND.USER_TEXT, text });
        updateChatThreadDraft(thread.id, {
          ...thread.draft,
          instructions: appendInstruction(thread.draft.instructions, text),
        });
        markChatThreadAwaiting(thread.id);
        return true;
      }

      const route = resolveComposerRoute(text);

      if (route === null) {
        return false;
      }

      if (route.kind === 'topic') {
        startTopicThread(route.topic);
        return true;
      }

      attachRoute(route);
      return true;
    },
    [attachRoute, commitStaged, staged, startTopicThread, thread],
  );

  const canSubmit = useCallback(
    (text: string) => canSubmitComposer(text, thread !== undefined),
    [thread],
  );

  const handleContentSizeChange = useCallback(() => {
    if (thread === undefined) {
      return;
    }

    scrollRef.current?.scrollToEnd({ animated: true });
  }, [thread]);

  const renderJob = useCallback(
    (messageJobId: string) =>
      thread === undefined || thread.jobId !== messageJobId ? null : (
        <JobSection
          status={thread.status}
          jobId={messageJobId}
          deckId={thread.deckId}
          job={job}
          onStop={session.stop}
          onRetry={session.build}
        />
      ),
    [job, session.build, session.stop, thread],
  );

  const renderMessage = useCallback(
    (message: ChatMessageRow) =>
      thread === undefined ? null : (
        <ChatMessage
          key={message.id}
          body={message.body}
          title={thread.title}
          draft={thread.draft}
          onChangeCardCount={session.setCardCount}
          onOpenTypes={openNoteTypes}
          onOpenLanguage={openDeckLanguage}
          renderJob={renderJob}
        />
      ),
    [openDeckLanguage, openNoteTypes, renderJob, session.setCardCount, thread],
  );

  const canPullNewChat = thread !== undefined;
  const pull = usePullNewChat(canPullNewChat, startNewChat);
  const swipeHistory = useSwipeHistory(hasThreads, openHistory);

  const canBuild =
    thread !== undefined && thread.status === CHAT_THREAD_STATUS.AWAITING_CONFIRMATION;

  const attachmentView =
    staged === null ? null : { filename: staged.document.filename, sourceKind: staged.sourceKind };

  const footer = (
    <View className="gap-2">
      {canBuild ? (
        <Button
          label={t('plan.build', { count: thread.draft.cardCount })}
          size="large"
          onPress={session.build}
          isLoading={session.isSubmitting}
        />
      ) : null}

      <ChatComposer
        placeholder={
          thread === undefined ? t('composer.placeholder') : t('composer.placeholderChange')
        }
        attachment={attachmentView}
        isPending={attach.isPending}
        isUploading={attach.isUploading}
        uploadPercent={attach.uploadPercent}
        errorMessage={attachErrorMessage}
        onSend={send}
        canSubmit={canSubmit}
        onSelectSource={chooseSource}
        onRemoveAttachment={clearStaged}
      />
    </View>
  );

  return (
    <Screen
      underTabBar
      headerFade
      header={
        <ChatHeader
          title={thread === undefined ? t('header.newDeck') : thread.title}
          hasHistory={hasThreads}
          canStartNewChat={thread !== undefined}
          onOpenHistory={openHistory}
          onNewChat={startNewChat}
        />
      }
      footer={footer}
      bleedTop
    >
      {(topInset) => (
        <>
          <GestureDetector gesture={swipeHistory}>
            <Animated.ScrollView
              ref={scrollRef}
              className="flex-1"
              contentContainerClassName="gap-3 pb-2"
              contentContainerStyle={{
                flexGrow: 1,
                paddingTop: topInset + SCREEN_TOP_GAP.CHAT,
                justifyContent: thread === undefined ? 'flex-start' : 'flex-end',
              }}
              onContentSizeChange={handleContentSizeChange}
              onScroll={pull.onScroll}
              scrollEventThrottle={16}
              alwaysBounceVertical={canPullNewChat}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Animated.View
                key={thread === undefined ? EMPTY_THREAD_KEY : thread.id}
                className="gap-3"
                entering={swapEntering}
              >
                {thread === undefined ? (
                  <ChatEmptyState onPickExample={send} />
                ) : (
                  session.messages.map(renderMessage)
                )}
              </Animated.View>
            </Animated.ScrollView>
          </GestureDetector>

          <View pointerEvents="none" className="absolute inset-x-0 bottom-0 items-center pb-2">
            <PullNewChat
              progress={pull.progress}
              armScale={pull.armScale}
              label={t('header.newChat')}
            />
          </View>

          <UrlSheet
            visible={attachStep === ATTACH_STEP.URL}
            onConfirm={confirmUrl}
            onClose={closeAttach}
          />
        </>
      )}
    </Screen>
  );
};
