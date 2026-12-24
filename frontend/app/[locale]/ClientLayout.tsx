'use client';
import CookieConsent from 'react-cookie-consent';
import { useTranslations } from 'next-intl';
import { notifyConsentChanged } from '../../lib/consent';
export default function ClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const t = useTranslations('site_chrome');
  return (
    <>
      {children}

      <CookieConsent
        disableStyles
        disableButtonStyles
        location="bottom"
        buttonText={t('cookie_accept')}
        cookieName="theocompass-consent"
        expires={365}
        sameSite="strict"
        enableDeclineButton
        declineButtonText={t('cookie_decline')}
        declineButtonClasses="inline-flex min-h-[44px] items-center justify-center border border-cerulean-600 px-4 py-2 meta font-semibold text-cerulean-200 transition-colors hover:border-cerulean-400 hover:text-paper"
        ariaAcceptLabel={t('cookie_accept_label')}
        ariaDeclineLabel={t('cookie_decline_label')}
        onAccept={() => notifyConsentChanged()}
        onDecline={() => notifyConsentChanged()}
        containerClasses="fixed inset-x-0 bottom-0 z-40 float-up flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-cerulean-800 bg-ink px-4 py-3 text-body text-paper md:px-6"
        contentClasses="min-w-0 flex-1 leading-snug"
        buttonWrapperClasses="flex shrink-0 flex-wrap gap-2"
        buttonClasses="inline-flex min-h-[44px] items-center justify-center bg-accent px-4 py-2 meta font-semibold text-white transition-colors hover:bg-accent-deep"
      >
        {t.rich('cookie_notice', {
          analytics: (chunks) => <strong className="font-semibold text-cerulean-200">{chunks}</strong>,
          privacy: (chunks) => (
            <a
              href="https://policies.google.com/privacy"
              target="_blank"
              rel="noreferrer"
              className="text-cerulean-200 underline decoration-cerulean-400 underline-offset-2 transition-colors hover:decoration-cerulean-200"
            >
              {chunks}
            </a>
          ),
        })}
      </CookieConsent>
    </>
  );
}
