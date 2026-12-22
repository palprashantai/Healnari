/**
 * HealNari Email Design System — "Premium Clinical: Calm & Care"
 * Table-based, inline-CSS, Gmail/Outlook/Apple-Mail compatible primitives.
 */

export const HEALNARI_EMAIL_TOKENS = {
  primary: '#244C40',
  primaryHover: '#1B3B31',
  secondary: '#789985',
  background: '#F6F4EC',
  surface: '#FFFFFF',
  surfaceSubtle: '#FCFBF8',
  surfaceSoft: '#EBF1EE',
  accent: '#D9A6A0',
  text: '#26352F',
  mutedText: '#58685F',
  subtleText: '#718078',
  border: '#E5E9E3',
  successBg: '#EDF6F2',
  successBorder: '#C6E2D5',
  successText: '#246649',
  warningBg: '#FBF5EA',
  warningBorder: '#EAD5B0',
  warningText: '#8F601C',
  dangerBg: '#FBF0F0',
  dangerBorder: '#ECCACA',
  dangerText: '#9E3A38',
  roseBg: '#FBF2F1',
  roseBorder: '#EED4D0',
  roseText: '#824B45',
  fontFamily: "'Inter', 'Segoe UI', Arial, Helvetica, sans-serif",
  monoFamily: "'Courier New', Courier, monospace",
} as const;

export type EmailBadgeTone = 'info' | 'success' | 'warning' | 'danger' | 'rose';

export function escapeEmailHtml(value: unknown): string {
  if (value === null || value === undefined) return '';
  const text =
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
      ? String(value)
      : JSON.stringify(value);
  return text.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      case "'":
        return '&#39;';
      default:
        return ch;
    }
  });
}

/**
 * Prevents javascript:/data: injection or open-redirect relative paths.
 */
export function sanitizeEmailUrl(
  rawUrl: string | undefined | null,
  fallbackBaseUrl: string,
): string {
  const base = (fallbackBaseUrl || 'https://healnari.vercel.app').replace(
    /\/$/,
    '',
  );
  const candidate = String(rawUrl || '').trim();
  if (!candidate) return base;
  if (candidate.startsWith('/')) {
    return `${base}${candidate}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return base;
  }
  return base;
}

export function EmailStatusBadge(options: {
  label: string;
  tone?: EmailBadgeTone;
}): string {
  const t = HEALNARI_EMAIL_TOKENS;
  const palette: Record<
    EmailBadgeTone,
    { bg: string; bd: string; fg: string }
  > = {
    info: { bg: t.surfaceSoft, bd: '#C8D9CE', fg: t.primary },
    success: { bg: t.successBg, bd: t.successBorder, fg: t.successText },
    warning: { bg: t.warningBg, bd: t.warningBorder, fg: t.warningText },
    danger: { bg: t.dangerBg, bd: t.dangerBorder, fg: t.dangerText },
    rose: { bg: t.roseBg, bd: t.roseBorder, fg: t.roseText },
  };
  const c = palette[options.tone || 'info'];
  return `<table cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px 0;"><tr><td style="background-color:${c.bg};border:1px solid ${c.bd};border-radius:999px;padding:4px 12px;font-family:${t.fontFamily};font-size:11px;font-weight:700;color:${c.fg};letter-spacing:0.4px;text-transform:uppercase;">${options.label}</td></tr></table>`;
}

export function EmailHeading(text: string): string {
  return `<h1 style="margin:0 0 12px 0;font-family:${HEALNARI_EMAIL_TOKENS.fontFamily};font-size:22px;line-height:1.3;font-weight:800;color:${HEALNARI_EMAIL_TOKENS.text};letter-spacing:-0.3px;">${text}</h1>`;
}

export function EmailParagraph(html: string, muted = false): string {
  const color = muted
    ? HEALNARI_EMAIL_TOKENS.mutedText
    : HEALNARI_EMAIL_TOKENS.text;
  const size = muted ? '13px' : '15px';
  return `<p style="margin:0 0 14px 0;font-family:${HEALNARI_EMAIL_TOKENS.fontFamily};font-size:${size};line-height:1.65;color:${color};">${html}</p>`;
}

export function EmailInfoCard(options: {
  title?: string;
  rows: Array<{ label: string; value?: string | number | null }>;
  tone?: EmailBadgeTone;
}): string {
  const visible = (options.rows || []).filter(
    (r) =>
      r.value !== undefined &&
      r.value !== null &&
      String(r.value).trim() !== '',
  );
  if (visible.length === 0) return '';

  const t = HEALNARI_EMAIL_TOKENS;
  const accentColors: Record<EmailBadgeTone, string> = {
    info: t.primary,
    success: t.successText,
    warning: t.warningText,
    danger: t.dangerText,
    rose: '#824B45',
  };
  const accent = accentColors[options.tone || 'info'];

  const rowsHtml = visible
    .map(
      (r, idx) => `
      <tr>
        <td style="padding:7px 0;${idx > 0 ? `border-top:1px solid ${t.border};` : ''}font-family:${t.fontFamily};font-size:13px;color:${t.mutedText};width:38%;vertical-align:top;">${r.label}</td>
        <td style="padding:7px 0;${idx > 0 ? `border-top:1px solid ${t.border};` : ''}font-family:${t.fontFamily};font-size:13px;font-weight:700;color:${t.text};text-align:right;vertical-align:top;">${r.value}</td>
      </tr>`,
    )
    .join('');

  return `
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0;background-color:${t.surfaceSubtle};border:1px solid ${t.border};border-left:4px solid ${accent};border-radius:10px;">
    <tr>
      <td style="padding:16px 18px;">
        ${options.title ? `<p style="margin:0 0 10px 0;font-family:${t.fontFamily};font-size:11px;font-weight:800;color:${accent};text-transform:uppercase;letter-spacing:0.6px;">${options.title}</p>` : ''}
        <table width="100%" cellpadding="0" cellspacing="0" border="0">${rowsHtml}</table>
      </td>
    </tr>
  </table>`;
}

export function EmailPrimaryButton(options: {
  href: string;
  label: string;
}): string {
  const t = HEALNARI_EMAIL_TOKENS;
  return `
  <table cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 16px 0;">
    <tr>
      <td align="center" bgcolor="${t.primary}" style="border-radius:10px;background-color:${t.primary};">
        <a href="${options.href}" target="_blank" style="display:inline-block;padding:13px 26px;font-family:${t.fontFamily};font-size:14px;font-weight:700;color:#FFFFFF;text-decoration:none;border-radius:10px;">${options.label}</a>
      </td>
    </tr>
  </table>`;
}

export function EmailSecondaryButton(options: {
  href: string;
  label: string;
}): string {
  const t = HEALNARI_EMAIL_TOKENS;
  return `
  <table cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 16px 0;">
    <tr>
      <td align="center" bgcolor="#FFFFFF" style="border-radius:10px;border:1px solid ${t.primary};background-color:#FFFFFF;">
        <a href="${options.href}" target="_blank" style="display:inline-block;padding:11px 22px;font-family:${t.fontFamily};font-size:13px;font-weight:700;color:${t.primary};text-decoration:none;border-radius:10px;">${options.label}</a>
      </td>
    </tr>
  </table>`;
}

export function EmailDivider(): string {
  return `<table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;"><tr><td style="border-top:1px solid ${HEALNARI_EMAIL_TOKENS.border};font-size:1px;line-height:1px;">&nbsp;</td></tr></table>`;
}

export function HealNariLogo(options: {
  frontendUrl: string;
  logoUrl?: string;
  roleTag?: string;
}): string {
  const t = HEALNARI_EMAIL_TOKENS;
  const logoSrc =
    options.logoUrl || `${options.frontendUrl}/brand/healnari-icon-v2.png`;
  return `
  <a href="${options.frontendUrl}" target="_blank" style="text-decoration:none;display:inline-block;">
    <table cellpadding="0" cellspacing="0" border="0">
      <tr>
        <td style="vertical-align:middle;padding-right:10px;">
          <img src="${logoSrc}" alt="HealNari" width="38" height="38" style="display:block;width:38px;height:38px;border-radius:10px;object-fit:contain;border:1px solid ${t.border};background-color:${t.surfaceSoft};" />
        </td>
        <td style="vertical-align:middle;text-align:left;">
          <span style="display:block;font-family:${t.fontFamily};font-size:20px;font-weight:800;color:${t.primary};letter-spacing:-0.4px;line-height:1.1;">HealNari</span>
          <span style="display:block;font-family:${t.fontFamily};font-size:11px;font-weight:600;color:${t.mutedText};letter-spacing:0.3px;margin-top:2px;">${options.roleTag || "Women's Healthcare, With Care"}</span>
        </td>
      </tr>
    </table>
  </a>`;
}

export function EmailSupportSection(options: {
  supportEmail: string;
  frontendUrl: string;
}): string {
  const t = HEALNARI_EMAIL_TOKENS;
  return `
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:18px;background-color:${t.surfaceSubtle};border:1px solid ${t.border};border-radius:10px;">
    <tr>
      <td style="padding:14px 16px;font-family:${t.fontFamily};font-size:12px;line-height:1.55;color:${t.mutedText};text-align:center;">
        Questions or need help? Contact HealNari Care Support at
        <a href="mailto:${options.supportEmail}" style="color:${t.primary};font-weight:700;text-decoration:underline;">${options.supportEmail}</a>
        or visit your <a href="${options.frontendUrl}" style="color:${t.primary};font-weight:700;text-decoration:underline;">HealNari Portal</a>.
      </td>
    </tr>
  </table>`;
}

export function EmailFooter(options: {
  frontendUrl: string;
  supportEmail: string;
  unsubscribeUrl?: string;
  isOptionalReminder?: boolean;
}): string {
  const t = HEALNARI_EMAIL_TOKENS;
  const year = new Date().getFullYear();
  return `
  <tr>
    <td class="footer-cell" style="padding:22px 32px 26px 32px;background-color:${t.surfaceSubtle};border-top:1px solid ${t.border};text-align:center;font-family:${t.fontFamily};">
      <p style="margin:0 0 6px 0;font-size:12px;font-weight:700;color:${t.text};">HealNari &mdash; Clinical Telemedicine &amp; Clinic Care Platform</p>
      <p style="margin:0 0 10px 0;font-size:11px;line-height:1.5;color:${t.mutedText};">
        Secure clinical portal access &bull; Protected health privacy &bull; For emergencies, please contact local emergency medical services.
      </p>
      <p style="margin:0;font-size:11px;line-height:1.6;color:${t.subtleText};">
        &copy; ${year} HealNari. All rights reserved. &bull;
        <a href="${options.frontendUrl}/legal/privacy" style="color:${t.primary};text-decoration:underline;">Privacy</a> &bull;
        <a href="${options.frontendUrl}/legal/terms" style="color:${t.primary};text-decoration:underline;">Terms</a>
        ${options.unsubscribeUrl ? ` &bull; <a href="${options.unsubscribeUrl}" style="color:${t.primary};text-decoration:underline;">${options.isOptionalReminder ? 'Unsubscribe / Notification Preferences' : 'Notification Preferences'}</a>` : ''}
      </p>
    </td>
  </tr>`;
}

export function wrapWithHealNariLayout(options: {
  bodyHtml: string;
  preheader?: string;
  frontendUrl: string;
  supportEmail?: string;
  roleTag?: string;
  unsubscribeUrl?: string;
  isOptionalReminder?: boolean;
}): string {
  if (options.bodyHtml && options.bodyHtml.toLowerCase().includes('<html')) {
    return options.bodyHtml;
  }

  const t = HEALNARI_EMAIL_TOKENS;
  const baseUrl = (
    options.frontendUrl || 'https://healnari.vercel.app'
  ).replace(/\/$/, '');
  const supportEmail = options.supportEmail || 'support@healnari.app';
  const preheader = options.preheader ? escapeEmailHtml(options.preheader) : '';
  const invisiblePadding = '&#847;&zwnj;&nbsp;&#8199;&shy;'.repeat(25);

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="format-detection" content="telephone=no,address=no,email=no,date=no,url=no">
  <title>HealNari</title>
  <!--[if mso]>
  <style type="text/css">
    body, table, td { font-family: Arial, Helvetica, sans-serif !important; }
  </style>
  <![endif]-->
  <style type="text/css">
    body { margin: 0 !important; padding: 0 !important; background-color: ${t.background}; -webkit-text-size-adjust: 100% !important; -ms-text-size-adjust: 100% !important; }
    table, td { border-collapse: collapse !important; mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { border: 0 !important; height: auto !important; line-height: 100% !important; outline: none !important; text-decoration: none !important; }
    a { color: ${t.primary}; }
    @media only screen and (max-width: 600px) {
      .email-container { width: 100% !important; max-width: 100% !important; border-radius: 12px !important; }
      .header-cell { padding: 20px 20px 16px 20px !important; }
      .content-cell { padding: 24px 20px !important; }
      .footer-cell { padding: 20px !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;background-color:${t.background};font-family:${t.fontFamily};color:${t.text};-webkit-font-smoothing:antialiased;">
  ${preheader ? `<div style="display:none;font-size:1px;color:${t.background};line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${preheader} ${invisiblePadding}</div>` : ''}
  <table width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${t.background}" style="width:100%;margin:0;padding:28px 12px;background-color:${t.background};">
    <tr>
      <td align="center">
        <table class="email-container" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${t.surface}" style="max-width:600px;width:100%;margin:0 auto;background-color:${t.surface};border-radius:16px;overflow:hidden;border:1px solid ${t.border};">
          <tr>
            <td bgcolor="${t.primary}" style="background-color:${t.primary};height:4px;font-size:1px;line-height:1px;">&nbsp;</td>
          </tr>
          <tr>
            <td class="header-cell" style="padding:24px 32px 18px 32px;border-bottom:1px solid ${t.border};background-color:${t.surface};">
              ${HealNariLogo({ frontendUrl: baseUrl, roleTag: options.roleTag })}
            </td>
          </tr>
          <tr>
            <td class="content-cell" style="padding:28px 32px 24px 32px;background-color:${t.surface};font-family:${t.fontFamily};color:${t.text};">
              ${options.bodyHtml}
              ${EmailSupportSection({ supportEmail, frontendUrl: baseUrl })}
            </td>
          </tr>
          ${EmailFooter({
            frontendUrl: baseUrl,
            supportEmail,
            unsubscribeUrl: options.unsubscribeUrl,
            isOptionalReminder: options.isOptionalReminder,
          })}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function htmlToPlainText(subject: string, html: string): string {
  let out = String(html || '');
  out = out.replace(/<style[\s\S]*?<\/style>/gi, '');
  out = out.replace(/<script[\s\S]*?<\/script>/gi, '');
  // Convert anchors to readable label (url)
  out = out.replace(
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_m, href, label) => {
      const cleanLabel = String(label || '')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      return cleanLabel ? `${cleanLabel} (${href})` : String(href);
    },
  );
  out = out.replace(/<\/(tr|p|div|h1|h2|h3|li)>/gi, '\n');
  out = out.replace(/<br\s*\/?>/gi, '\n');
  out = out.replace(/<\/td>/gi, '  ');
  out = out.replace(/<[^>]+>/g, '');
  out = out
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&bull;/gi, '•')
    .replace(/&mdash;/gi, '—')
    .replace(/&rarr;/gi, '->')
    .replace(/&copy;/gi, '(c)');
  out = out
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line, idx, arr) => line !== '' || (idx > 0 && arr[idx - 1] !== ''))
    .join('\n')
    .trim();

  return subject
    ? `${subject}\n${'='.repeat(Math.min(subject.length, 60))}\n\n${out}`
    : out;
}
