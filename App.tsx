import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator, Image, Keyboard, KeyboardAvoidingView, Linking, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { boardSearchUrl, documents, evidenceFor, parseSelection, retrieved, search, type Document, type Passage } from './src/search';
import { downloadModel, modelLabel, modelMegabytes, modelPage, modelState, removeModel, selectPassages } from './src/local-ai';

const palette = {
  navy: '#102B49', blue: '#164C80', background: '#F6F5F1', white: '#FFFFFF',
  ink: '#172D42', muted: '#4C5F70', line: '#DCE1E2', tint: '#EAF0F5', gold: '#DAB982',
  paper: '#F0EAE0',
};
const displayFace = Platform.select({ web: 'Georgia, serif', ios: 'Georgia', android: 'serif' });
const sampleQuestions = [
  'How are senators elected?',
  'How do I request sick leave?',
  'What is the faculty evaluation process?',
];
const tabs = [['ask', 'Ask'], ['search', 'Search'], ['library', 'Library']] as const;
type Tab = (typeof tabs)[number][0];
type Result = { query: string; passages: Passage[]; selections?: Passage[]; note?: string };
type OpenLink = (url: string) => void;

function Action({ label, onPress, primary = false, disabled = false }: {
  label: string; onPress: () => void; primary?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
    onPress={onPress} style={({ pressed }) => [s.action, primary && s.primary, (pressed || disabled) && s.dim]}>
    <Text style={[s.actionText, primary && s.primaryText]}>{label}</Text>
  </Pressable>;
}

function SourceLink({ text, url, open }: { text: string; url: string; open: OpenLink }) {
  const linkProps = Platform.OS === 'web'
    ? { href: url, hrefAttrs: { target: '_blank', rel: 'noopener noreferrer' } }
    : { onPress: () => open(url) };
  return <Pressable accessibilityRole="link" {...linkProps}
    style={({ pressed }) => [s.link, pressed && s.dim]}>
    <Text style={s.linkText}>{text} ↗</Text>
  </Pressable>;
}

function Library({ full, open, browse }: { full: boolean; open: OpenLink; browse: (doc: Document) => void }) {
  return <View style={s.library}>
    <Text accessibilityRole="header" style={s.sectionTitle}>Faculty documents</Text>
    <Text style={s.subtle}>Snapshot from {retrieved}</Text>
    {documents.map(doc => <View style={s.document} key={doc.id}>
      <View style={s.documentIcon} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Text style={s.documentGlyph}>▤</Text></View>
      <View style={s.docInfo}>
        <Text style={s.docTitle}>{doc.title}</Text>
        <Text style={s.docMeta}>{doc.owner} · {doc.indexed ? 'Searchable' : 'Official site'}</Text>
        {full && doc.edition && <Text style={s.subtle}>{doc.edition}</Text>}
        {full && doc.missingPages.length > 0 &&
          <Text style={s.subtle}>PDF pages without extractable text: {doc.missingPages.join(', ')}</Text>}
        {full && !doc.indexed && <Text style={s.subtle}>Browse and search current policy at TASB. The offline index is pending.</Text>}
        <View style={s.flexRow}>
          <SourceLink text={doc.indexed ? 'Open source' : 'Open manual'} url={doc.url} open={open} />
          {full && doc.indexed && <Action label="Search this document" onPress={() => browse(doc)} />}
        </View>
        {full && doc.landing !== doc.url &&
          <SourceLink text="AC publication page" url={doc.landing} open={open} />}
      </View>
    </View>)}
  </View>;
}

function Evidence({ passage, open, featured = false }: { passage: Passage; open: OpenLink; featured?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const doc = documents.find(item => item.id === passage.doc);
  return <View style={[s.evidence, featured && s.featuredEvidence]}>
    <View style={s.evidenceHeading}>
      <Text style={s.kicker}>{doc?.title}</Text>
      <Text style={s.citation}>{passage.locator}</Text>
    </View>
    <Text style={s.body} numberOfLines={expanded ? undefined : 5}>{passage.text}</Text>
    <View style={s.flexRow}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        onPress={() => setExpanded(!expanded)} style={({ pressed }) => [s.link, s.excerptAction, pressed && s.dim]}>
        <Text style={s.linkText}>{expanded ? 'Collapse excerpt' : 'Read excerpt'}</Text>
      </Pressable>
      <SourceLink text="Open source" url={passage.url} open={open} />
    </View>
  </View>;
}

function Workspace() {
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= 920;
  const illustrated = width >= 640 && fontScale <= 1.35;
  const [tab, setTab] = useState<Tab>('ask');
  const [inputs, setInputs] = useState({ ask: '', search: '' });
  const [scope, setScope] = useState('all');
  const [askResult, setAskResult] = useState<Result>();
  const [searchResult, setSearchResult] = useState<Result>();
  const [model, setModel] = useState<ReturnType<typeof modelState>>('unsupported');
  const [activity, setActivity] = useState<'answer' | 'install' | 'remove'>();
  const [notice, setNotice] = useState('');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const busy = useRef(false);
  useEffect(() => { setModel(modelState()); }, []);

  const open: OpenLink = url => {
    Linking.openURL(url).catch(() => setNotice('The source link could not be opened. Try again in your browser.'));
  };

  function chooseTab(next: Tab) {
    Keyboard.dismiss();
    setTab(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  }

  function changeScope(next: string) {
    setScope(next);
    setSearchResult(undefined);
  }

  function browse(doc: Document) {
    changeScope(doc.id);
    chooseTab('search');
  }

  async function manageModel() {
    if (busy.current) return;
    busy.current = true;
    const removing = model === 'ready';
    setActivity(removing ? 'remove' : 'install');
    setNotice('');
    try {
      if (removing) await removeModel();
      else await downloadModel();
      setNotice(removing ? 'The model was removed.' : 'On-device AI is ready.');
    } catch (error) {
      setNotice(error instanceof Error && error.message.startsWith('Free at least')
        ? error.message : 'Could not change the model installation. Check your connection and storage, then retry.');
    } finally {
      setModel(modelState());
      setActivity(undefined);
      busy.current = false;
    }
  }

  async function submit(mode: 'ask' | 'search', value: string) {
    const query = value.trim();
    if (!query || busy.current) return;
    Keyboard.dismiss();
    setInputs(previous => ({ ...previous, [mode]: query }));
    if (mode === 'search') {
      setSearchResult({ query, passages: search(query, scope).map(item => item.passage) });
      return;
    }
    const passages = evidenceFor(query);
    setAskResult({ query, passages });
    if (!passages.length || model !== 'ready') return;
    busy.current = true;
    setActivity('answer');
    try {
      const answer = await selectPassages(query, passages);
      const selections = parseSelection(answer, passages.length).map(index => passages[index]);
      setAskResult({ query, passages, selections,
        note: selections.length ? undefined : 'The on-device model did not find a direct answer. Review the related passages below.' });
    } catch {
      setAskResult({ query, passages, note: 'The on-device model could not run. Related source passages are available below.' });
    } finally {
      setActivity(undefined);
      busy.current = false;
    }
  }

  const result = tab === 'ask' ? askResult : searchResult;
  const asking = tab === 'ask';
  const board = documents.find(doc => doc.id === 'board');
  const related = result?.passages.filter(passage => !result.selections?.includes(passage)) ?? [];

  return <SafeAreaView style={s.shell}>
    <StatusBar style="dark" />
    <View style={s.header}>
      <View style={[s.headerInner, wide && s.headerWide]}>
        <View style={s.brand}>
          <Image source={require('./assets/ac-logo.png')} style={s.mark} resizeMode="contain" accessibilityIgnoresInvertColors />
          <View style={s.brandText}>
            <Text style={s.brandName} accessibilityRole="header">FacultySenateAC</Text>
            <Text style={s.docMeta}>Amarillo College Faculty Senate</Text>
          </View>
        </View>
        <View style={[s.tabBar, wide && s.tabBarWide]} accessibilityRole="tablist">
        {tabs.map(([key, label]) => <Pressable accessibilityRole="tab" accessibilityState={{ selected: tab === key }}
          key={key} onPress={() => chooseTab(key)} style={[s.tab, tab === key && s.activeTab]}>
          <Text style={[s.tabLabel, tab === key && s.activeTabLabel]}>{label}</Text>
        </Pressable>)}
        </View>
        {wide && <SourceLink text="Faculty Senate website" url="https://www.actx.edu/fac_senate/" open={open} />}
      </View>
    </View>
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={s.grow}>
      <ScrollView ref={scroll} keyboardShouldPersistTaps="handled" contentContainerStyle={[s.scroll, wide && s.scrollWide]}>
        <View style={[s.layout, wide && s.columns]}>
          <View style={s.main}>
            {tab !== 'library' ? <>
              <View style={s.hero}>
                <View style={[s.heroContent, illustrated && s.heroContentWide]}>
                  <View style={s.heroRule} accessibilityElementsHidden />
                  <Text accessibilityRole="header" style={[s.headline, illustrated && s.largeHeadline]}>
                    {asking ? 'Ask the documents.' : 'Find the exact text.'}
                  </Text>
                  <Text style={s.heroBody}>{asking
                    ? 'Find answers in faculty policies, employment guidance, and Senate documents.'
                    : 'Look up terms and phrases in the searchable faculty documents.'}</Text>
                  <View style={s.form}>
                    <TextInput value={inputs[tab]}
                      onChangeText={value => setInputs(previous => ({ ...previous, [tab]: value }))}
                      onSubmitEditing={() => void submit(tab, inputs[tab])}
                      accessibilityLabel={asking ? 'Your policy question' : 'Document search terms'}
                      placeholder={asking ? 'Type a policy question' : 'Enter a term or phrase'}
                      autoCapitalize={asking ? 'sentences' : 'none'} placeholderTextColor={palette.muted}
                      returnKeyType={asking ? 'go' : 'search'} maxLength={360} style={s.input} />
                    <Action label={asking ? 'Ask' : 'Search'} primary disabled={!!activity || !inputs[tab].trim()}
                      onPress={() => void submit(tab, inputs[tab])} />
                  </View>
                </View>
                {illustrated && <View style={s.heroArt}>
                  <Image source={require('./assets/library-hero.jpg')} style={s.heroImage} resizeMode="cover"
                    accessibilityRole="image" accessibilityLabel="Amarillo College logos staggered along the left ends of the three spines. Titles from top to bottom: Social Sciences, Mathematics, and Science." />
                </View>}
              </View>
              {asking ? <View style={s.prompts}>
                <Text accessibilityRole="header" style={s.sectionTitle}>Suggested questions</Text>
                <View style={s.questionList}>
                  {sampleQuestions.map((question, index) => <Pressable accessibilityRole="button"
                    accessibilityLabel={question} key={question} disabled={!!activity}
                    onPress={() => void submit('ask', question)}
                    style={({ pressed }) => [s.question, index > 0 && s.questionDivider, pressed && s.questionPressed]}>
                    <Text style={s.questionLabel}>{question}</Text>
                    <Text style={s.questionArrow} accessible={false}>→</Text>
                  </Pressable>)}
                </View>
              </View> : <View style={s.prompts}>
                <Text style={s.kicker}>SEARCH IN</Text>
                <View style={s.flexRow}>
                  {[{ id: 'all', title: 'All searchable sources' }, ...documents.filter(doc => doc.indexed)].map(doc =>
                    <Pressable accessibilityRole="button" accessibilityState={{ selected: scope === doc.id }}
                      key={doc.id} onPress={() => changeScope(doc.id)}
                      style={[s.action, scope === doc.id && s.selected]}>
                      <Text style={s.actionText}>{doc.title}</Text>
                    </Pressable>)}
                </View>
              </View>}
              {activity === 'answer' && asking && <View style={s.progress}>
                <ActivityIndicator color={palette.blue} /><Text accessibilityLiveRegion="polite" style={s.body}>Checking sources on your device…</Text>
              </View>}
              {!!result && (!asking || activity !== 'answer') && <View style={s.result}>
                <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={s.sectionTitle}>
                  {result.selections?.length ? 'AI-selected evidence' : asking ? 'Relevant passages' : 'Search results'}
                </Text>
                <Text style={s.resultQuery}>“{result.query}”</Text>
                {result.note && <Text style={s.body}>{result.note}</Text>}
                {result.passages.length === 0 && <Text style={s.body}>
                  No matching text in the searchable sources. Try a shorter or more specific phrase.
                </Text>}
                {result.selections?.map(passage => <Evidence key={passage.id} passage={passage} open={open} featured />)}
                {!!result.selections?.length && related.length > 0 && <Text style={s.kicker}>RELATED PASSAGES</Text>}
                {related.map((passage, index) => <Evidence key={passage.id} passage={passage} open={open}
                  featured={index === 0 && !result.selections?.length} />)}
              </View>}
              {board && !board.indexed && <View style={s.coverage}>
                <Text style={s.docTitle}>Board Policy Manual</Text>
                <Text style={s.subtle}>Search current policies on TASB.</Text>
                {!asking && !!inputs.search.trim() &&
                  <SourceLink text="Search this term on TASB" url={boardSearchUrl(inputs.search)} open={open} />}
                <SourceLink text="Open the Board Policy Manual" url={board.url} open={open} />
              </View>}
              {asking && model !== 'unsupported' && <View style={s.settings}>
                <View style={s.flexRow}>
                  <Text accessibilityRole="header" style={s.docTitle}>On-device AI</Text>
                  <Text style={s.status}>{model === 'ready' ? 'READY' : 'OPTIONAL DOWNLOAD'}</Text>
                </View>
                <Text style={s.body}>The free model selects relevant source passages on your phone. Your questions stay on the device.</Text>
                <View style={s.flexRow}>
                  <Action label={activity === 'install' ? 'Downloading…' : activity === 'remove' ? 'Removing…' : model === 'ready'
                    ? 'Remove model' : `Download model · ${modelMegabytes} MB`}
                    disabled={!!activity} onPress={() => void manageModel()} />
                  <SourceLink text={modelLabel} url={modelPage} open={open} />
                </View>
              </View>}
            </> : <Library full open={open} browse={browse} />}
            {!!notice && <Text style={s.notice} accessibilityLiveRegion="polite">{notice}</Text>}
            {!wide && <SourceLink text="Faculty Senate website" url="https://www.actx.edu/fac_senate/" open={open} />}
          </View>
          {wide && tab !== 'library' && <View style={s.sidebar}><Library full={false} open={open} browse={browse} /></View>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export default function App() {
  return <SafeAreaProvider><Workspace /></SafeAreaProvider>;
}

const s = StyleSheet.create({
  shell: { flex: 1, backgroundColor: palette.background },
  grow: { flex: 1 },
  header: { backgroundColor: palette.white, borderBottomColor: palette.line, borderBottomWidth: 1 },
  headerInner: { width: '100%', maxWidth: 1260, alignSelf: 'center', paddingHorizontal: 22, paddingTop: 13 },
  headerWide: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 11, gap: 20 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 },
  brandText: { flexShrink: 1 },
  mark: { width: 54, height: 54 },
  brandName: { color: palette.navy, fontSize: 22, fontWeight: '800', letterSpacing: -0.65 },
  tabBar: { marginTop: 9, flexDirection: 'row', gap: 20 },
  tabBarWide: { marginTop: 0, gap: 19 },
  tab: { paddingVertical: 10, paddingHorizontal: 9, minHeight: 44, borderBottomWidth: 3, borderColor: 'transparent' },
  activeTab: { borderColor: palette.blue },
  tabLabel: { color: palette.muted, fontSize: 15, fontWeight: '600' },
  activeTabLabel: { color: palette.blue, fontWeight: '800' },
  scroll: { paddingHorizontal: 16, paddingTop: 20, paddingBottom: 36 },
  scrollWide: { paddingHorizontal: 24, paddingTop: 32 },
  layout: { width: '100%', alignSelf: 'center', maxWidth: 1212, gap: 24 },
  columns: { flexDirection: 'row', alignItems: 'flex-start' },
  main: { flex: 1, minWidth: 0, gap: 24 },
  sidebar: { width: 322 },
  hero: { backgroundColor: palette.navy, borderRadius: 16, flexDirection: 'row', overflow: 'hidden' },
  heroContent: { flex: 1, minWidth: 0, padding: 22, gap: 13, justifyContent: 'center' },
  heroContentWide: { paddingHorizontal: 29, paddingVertical: 28 },
  heroRule: { height: 3, width: 34, backgroundColor: palette.gold, borderRadius: 2, marginBottom: 2 },
  heroArt: { width: '30%', minWidth: 186, maxWidth: 225, backgroundColor: palette.paper },
  heroImage: { width: '100%', height: '100%', position: 'absolute' },
  headline: { fontFamily: displayFace, fontSize: 41, fontWeight: '400', letterSpacing: -1.4, color: palette.white },
  largeHeadline: { fontSize: 54, letterSpacing: -2.05 },
  heroBody: { fontSize: 15, lineHeight: 23, color: '#E4ECF3', maxWidth: 400 },
  form: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 9, backgroundColor: palette.white,
    padding: 5, marginTop: 6 },
  input: { flex: 1, minWidth: 0, minHeight: 46, paddingHorizontal: 10, color: palette.ink, fontSize: 16 },
  action: { minHeight: 44, maxWidth: '100%', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 12,
    borderWidth: 1, borderColor: palette.line, borderRadius: 10, backgroundColor: palette.white },
  primary: { backgroundColor: palette.blue, borderColor: palette.blue },
  dim: { opacity: 0.62 },
  actionText: { fontSize: 14, fontWeight: '700', color: palette.blue },
  primaryText: { color: palette.white, fontSize: 15 },
  selected: { backgroundColor: palette.tint, borderColor: palette.blue },
  prompts: { gap: 11 },
  questionList: { backgroundColor: palette.white, borderWidth: 1, borderColor: palette.line, borderRadius: 12, overflow: 'hidden' },
  question: { minHeight: 50, paddingVertical: 9, paddingHorizontal: 15, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  questionDivider: { borderTopWidth: 1, borderTopColor: palette.line },
  questionPressed: { backgroundColor: palette.tint },
  questionLabel: { flexShrink: 1, fontSize: 15, lineHeight: 22, fontWeight: '600', color: palette.ink },
  questionArrow: { fontSize: 21, color: palette.blue },
  flexRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  kicker: { color: palette.blue, fontSize: 12, fontWeight: '800', letterSpacing: 0.85, textTransform: 'uppercase' },
  sectionTitle: { color: palette.navy, fontFamily: displayFace, fontWeight: '400', fontSize: 27, letterSpacing: -0.5 },
  subtle: { color: palette.muted, fontSize: 14, lineHeight: 21 },
  docMeta: { color: palette.muted, fontSize: 13, lineHeight: 19 },
  docTitle: { color: palette.ink, fontSize: 16, lineHeight: 23, fontWeight: '800' },
  library: { backgroundColor: palette.white, borderRadius: 13, padding: 19, gap: 8, borderWidth: 1, borderColor: palette.line },
  document: { borderTopWidth: 1, borderColor: palette.line, paddingTop: 12, marginTop: 4,
    flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  documentIcon: { width: 35, height: 39, backgroundColor: palette.tint, alignItems: 'center', justifyContent: 'center', borderRadius: 9 },
  documentGlyph: { color: palette.blue, fontSize: 19, fontWeight: '700' },
  docInfo: { flex: 1, gap: 2 },
  link: { minHeight: 44, justifyContent: 'center', maxWidth: '100%' },
  linkText: { color: palette.blue, fontWeight: '700', fontSize: 14 },
  result: { gap: 12 },
  resultQuery: { fontSize: 15, lineHeight: 22, color: palette.muted, marginBottom: 2 },
  evidence: { padding: 16, gap: 12, borderWidth: 1, borderColor: palette.line, borderRadius: 12, backgroundColor: palette.white },
  evidenceHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 7 },
  featuredEvidence: { borderLeftWidth: 3, borderLeftColor: palette.blue },
  citation: { color: palette.ink, fontSize: 13, fontWeight: '700', backgroundColor: palette.tint,
    borderRadius: 5, paddingHorizontal: 8, paddingVertical: 5 },
  excerptAction: { paddingHorizontal: 10, marginRight: 5, backgroundColor: palette.tint, borderRadius: 7 },
  body: { color: palette.ink, fontSize: 15, lineHeight: 23 },
  progress: { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 12 },
  settings: { borderColor: palette.line, borderWidth: 1, padding: 15, borderRadius: 13, backgroundColor: palette.white, gap: 7 },
  coverage: { borderLeftWidth: 3, borderColor: '#A48758', borderRadius: 7, paddingHorizontal: 15, paddingTop: 11, backgroundColor: palette.paper },
  status: { color: palette.blue, fontWeight: '800', letterSpacing: 0.5, fontSize: 10,
    backgroundColor: palette.tint, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 4 },
  notice: { padding: 12, borderRadius: 10, backgroundColor: palette.tint, color: palette.navy },
});
