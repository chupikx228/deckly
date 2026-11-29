const CC_ZERO = /^cc0-(.+)$/i;
const CC_BY = /^cc-by(-sa)?-(.+)$/i;
const PUBLIC_DOMAIN = /^public-domain$/i;

export const LICENSE_KIND = {
  CREATIVE_COMMONS: 'creativeCommons',
  PUBLIC_DOMAIN: 'publicDomain',
  UNRECOGNISED: 'unrecognised',
} as const;

export type LicenseKind = (typeof LICENSE_KIND)[keyof typeof LICENSE_KIND];

export type LicenseDescriptor =
  | { readonly kind: typeof LICENSE_KIND.CREATIVE_COMMONS; readonly label: string }
  | { readonly kind: typeof LICENSE_KIND.PUBLIC_DOMAIN }
  | { readonly kind: typeof LICENSE_KIND.UNRECOGNISED; readonly label: string };

export const describeLicense = (spdxId: string): LicenseDescriptor => {
  const trimmed = spdxId.trim();

  if (PUBLIC_DOMAIN.test(trimmed)) {
    return { kind: LICENSE_KIND.PUBLIC_DOMAIN };
  }

  const ccZero = CC_ZERO.exec(trimmed);

  if (ccZero !== null) {
    return { kind: LICENSE_KIND.CREATIVE_COMMONS, label: `CC0 ${ccZero[1] ?? ''}`.trim() };
  }

  const ccBy = CC_BY.exec(trimmed);

  if (ccBy !== null) {
    const shareAlike = ccBy[1] === undefined ? '' : '-SA';

    return {
      kind: LICENSE_KIND.CREATIVE_COMMONS,
      label: `CC BY${shareAlike} ${ccBy[2] ?? ''}`.trim(),
    };
  }

  return { kind: LICENSE_KIND.UNRECOGNISED, label: trimmed };
};
