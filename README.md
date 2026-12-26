# FacultySenateAC

A mobile reference app for the Amarillo College Faculty Senate. It provides search, source-linked answers, and a document library from one iPhone, Android, and web project.

## What faculty can do

- **Ask.** Ask a question in plain language and read relevant passages from AC documents. On iPhone and Android, the included model selects the passages that best answer the question. The model can abstain. Answers display source text with citations. Search and the bundled excerpts work offline in the installed mobile app.
- **Search.** Look up words or phrases across all indexed documents or within one document. Results link to the official publication, including the PDF page where available.
- **Library.** Open official documents and see which sources are included in the searchable snapshot.

Faculty can use the native AI without signing in, buying a subscription, or providing an API key. Questions and ordinary searches stay on the device. A faculty member can explicitly open a Board search on the TASB site. The native installer includes the 271 MB model. The build process fetches the pinned model from Hugging Face and checks its SHA-256 before packaging. Android copies the packaged resource into its local cache on first use. Opening a citation connects to the publication site. The web build uses the same local document retrieval and displays source excerpts.

## Source coverage

| Publication | Coverage | Official source |
| --- | --- | --- |
| Board Policy Manual | Live full-text search on TASB. Offline index pending an authorized export. | [AC Board Policy Manual](https://www.actx.edu/president/board-policy-manual) · [TASB Policy Online](https://pol.tasb.org/PolicyOnline?key=1003) |
| Employee Handbook | Indexed from the July 10, 2026 PDF linked by HR at retrieval. | [HR publication page](https://www.actx.edu/hr/employee-handbook) |
| Academic Affairs Manual | Indexed from the November 2026 PDF linked by AC at retrieval. | [Academic Affairs publication page](https://www.actx.edu/ie/academic-affairs-manual) |
| Faculty Senate Constitution | Indexed from the published page. | [Constitution](https://www.actx.edu/fac_senate/faculty-senate-constitution) |
| Faculty Senate Bylaws | Indexed from the published page. | [Bylaws](https://www.actx.edu/fac_senate/faculty-senate-bylaws) |

The TASB portal returned HTTP 403 to automated retrieval. The official browser search returned current results, including BGC(LOCAL) and BGC(LEGAL). Faculty can choose “Search this term on TASB” to send a search term to the live manual. The offline index needs an authorized current export. The portal distinguishes AC’s adopted local policy from legal and model materials TASB owns. [TASB copyright and disclaimer](https://pol.tasb.org/PolicyOnline/Disclosures?key=1003&disclosureTypeId=2) The included handbook itself directs readers to current Board policy when policies change.

The snapshot includes the retrieval date, source URLs, source-file SHA-256 fingerprints, available publication metadata, and PDF page locators in [src/corpus.json](src/corpus.json). The importer extracts PDF text with Poppler and the Senate articles from the main content of each web page. It normalizes whitespace and indexes overlapping passages within each page or article. PDF text extraction can flatten tables and punctuation. Poppler reported one marked-content warning in the handbook and produced a text layer for each page. Open the official PDF to verify formatting and context.

Search ranks direct term coverage and phrase matches. Questions use the same corpus with a small vocabulary of common alternate terms. “Faculty evaluation” also looks for the Academic Affairs Manual’s Faculty Performance Review heading. The local model sees up to four candidate excerpts and returns their IDs or abstains. The app cites the selected excerpts verbatim as extracted. When the model is unavailable, retrieval supplies the related passages. [Model card and Apache-2.0 license](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct-GGUF) · [Pinned quantization](https://huggingface.co/bartowski/SmolLM2-360M-Instruct-GGUF/tree/7be6f65f1db715fe5dc5a4634c0d459b4eed42ec)

## Run and build

Install with a current Node LTS and npm.

```sh
npm ci
npm run typecheck
npm test
npm run web
```

Build the static web companion with `npm run build:web`. Serve `dist/` at the root of an approved HTTPS host. Share its URL through the faculty channels AC documents, including Outlook, Teams, or AC Connect. Campus-level device and app usage rankings were unavailable. [AC remote staff tools](https://www.actx.edu/remote/staff) · [AC Connect for employees](https://www.actx.edu/hr/ac-connect)

Run `npm run prepare:model` before building a native release locally. EAS runs the same preparation automatically. The web build does not use the model file.

### Native pilot

The iOS preview uses the Individual Apple Developer team and the pilot bundle identifier `com.akfave99.facultysenateac.pilot`. The production iOS identifier and Android package remain `edu.actx.facultysenateac`. Confirm those identifiers and account ownership with the campus release owner before institutional distribution. The model requires a native build.

```sh
npx eas-cli@latest device:create
npx eas-cli@latest build --platform all --profile preview
```

The preview profile generates an Android APK and an iOS ad hoc build. Register the pilot iPhones before building. For broader distribution, use the production build profile, then submit through the college's App Store Connect and Google Play Console accounts. Developer account and build-service costs are separate from in-app AI use. [Expo internal distribution](https://docs.expo.dev/build/internal-distribution/) · [Expo build profiles](https://docs.expo.dev/build/eas-json/)

The generated templates target iOS 16.4 and Android API 24 or later. Use this sequence on an iPhone and an Android phone before broader distribution.

1. Install the preview build. On the first launch, search the handbook for `sick leave`, open a result, and verify that the PDF page matches the in-app citation.
2. Ask “What is the faculty evaluation process?” and verify that the first passage is Faculty Performance Review from the Academic Affairs Manual. Ask “How are senators elected?” and verify that at least one result points to the Senate Constitution’s membership section.
3. Search for `faculty senate` and use “Search this term on TASB.” Confirm that the browser shows the official Board Policy Manual results.
4. On a fresh install, turn on airplane mode and make sure Wi-Fi is off. Ask the sick leave question and verify that “AI-selected evidence” includes the Employee Handbook citation. Search the handbook again while offline.
5. Reconnect, then check the Ask, Search, and Library screens with VoiceOver or TalkBack and larger text enabled.

For each device, record the build, operating system, observed results, and any failures before distributing the release.

### iOS upload credentials

Apple's app-specific password authenticates the upload of a signed iOS build to App Store Connect. The iOS build first needs signing through the Apple Developer team. EAS also needs an Expo sign-in and a linked Expo project. [Expo app-specific password guidance](https://github.com/expo/fyi/blob/main/apple-app-specific-password.md) · [Apple provisioning profiles](https://developer.apple.com/help/account/provisioning-profiles/create-an-app-store-provisioning-profile/)

For the upload step, enter your Apple Account email as `EXPO_APPLE_ID` and app-specific password as `EXPO_APPLE_APP_SPECIFIC_PASSWORD` in `.env.ios-submit.local`. This file is ignored by Git. Load it only for the submission command, after choosing the signed App Store build intended for TestFlight:

```sh
(
  set -a
  source ./.env.ios-submit.local
  set +a
  eas submit --platform ios --id YOUR_SIGNED_APP_STORE_BUILD_ID
)
```

### Refresh the documents

With Python 3 and Poppler's `pdftotext` installed, run `python3 scripts/refresh-sources.py`. Review the results and rebuild the app. To add searchable Board policy, obtain the current complete, text-selectable TASB export and its confirmed edition from the Board or records owner:

```sh
python3 scripts/refresh-sources.py --board-pdf /path/to/current-export.pdf --board-edition "Confirmed edition or export date"
```

Keep that verified export available for subsequent refreshes. The app uses its PDF page positions as locators and links citations to the live TASB manual. The export itself remains outside the application. Obtain authorization before redistributing any nonpublic material or moving it into the bundled index.
