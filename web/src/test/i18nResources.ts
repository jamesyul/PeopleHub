import i18n from '@/lib/i18n'
import absence from '@/locales/en/absence.json'
import common from '@/locales/en/common.json'
import errors from '@/locales/en/errors.json'
import pay from '@/locales/en/pay.json'
import time from '@/locales/en/time.json'

/** The lazy resource backend does not run under jsdom, so tests that read texts add the English bundles by hand. */
export async function loadEnglishTexts() {
  await i18n.changeLanguage('en')
  const bundles = { absence, common, errors, pay, time }
  for (const [ns, data] of Object.entries(bundles))
    i18n.addResourceBundle('en', ns, data, true, true)
}
