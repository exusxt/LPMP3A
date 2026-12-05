# Contributing

## Adding a translation

Translations live in `src/renderer/src/locales/`. Each JSON file is discovered
automatically, so adding a language does not require changing application code.

1. Copy `en.json` and name the copy with the language's locale code, such as
   `fr.json` or `pt-BR.json`.
2. Set `name` to the language name shown in Settings.
3. Translate the values in `translations`. Keep every English key unchanged,
   keep all keys present, and preserve placeholders such as `{count}` and
   `{version}` in the translated value.
4. Run `npm test -- --run tests/i18n.test.ts` and `npm run typecheck`.
5. Submit the locale file in a pull request.

The test checks that every locale contains exactly the same keys as English.
When English adds a new phrase, copy its key into each locale and translate its
value. Missing runtime translations fall back to English, but complete files
make the language easier to maintain and review.
