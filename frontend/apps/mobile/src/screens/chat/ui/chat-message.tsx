import { useTranslation } from 'react-i18next';

import {
  CHAT_MESSAGE_KIND,
  CHAT_NOTICE,
  type ChatMessageBody,
  type ChatNotice,
  type ChatThreadDraft,
} from '@/shared/db';

import { AssistantNotice } from './assistant-notice';
import { AttachmentBubble } from './attachment-bubble';
import { PlanCard } from './plan-card';
import { UserBubble } from './user-bubble';

const NOTICE_TEXT_KEY = {
  [CHAT_NOTICE.PLAN_INTRO]: 'plan.intro',
} as const satisfies Record<ChatNotice, string>;

export interface ChatMessageProps {
  body: ChatMessageBody;
  title: string;
  draft: ChatThreadDraft;
  onChangeCardCount: (cardCount: number) => void;
  onOpenTypes: () => void;
  onOpenLanguage: () => void;
  renderJob: (jobId: string) => React.ReactNode;
}

export const ChatMessage = ({
  body,
  title,
  draft,
  onChangeCardCount,
  onOpenTypes,
  onOpenLanguage,
  renderJob,
}: ChatMessageProps) => {
  const { t } = useTranslation('chat');

  switch (body.kind) {
    case CHAT_MESSAGE_KIND.USER_TEXT:
      return <UserBubble text={body.text} />;
    case CHAT_MESSAGE_KIND.ASSISTANT_NOTICE:
      return <AssistantNotice text={t(NOTICE_TEXT_KEY[body.notice])} />;
    case CHAT_MESSAGE_KIND.ATTACHMENT:
      return <AttachmentBubble sourceKind={body.sourceKind} filename={body.filename} />;
    case CHAT_MESSAGE_KIND.PLAN:
      return (
        <PlanCard
          title={title}
          draft={draft}
          onChangeCardCount={onChangeCardCount}
          onOpenTypes={onOpenTypes}
          onOpenLanguage={onOpenLanguage}
        />
      );
    case CHAT_MESSAGE_KIND.JOB:
      return renderJob(body.jobId);
  }
};
