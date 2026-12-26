import corpus from './corpus.json' with { type: 'json' };

export const { documents, retrieved } = corpus;
export type Passage = (typeof corpus.passages)[number];
export type Document = (typeof documents)[number];
export type Match = { passage: Passage; score: number };

const stop = new Set('a an and are as at be by can could did do does for from had has have how i in is it me my of on or our should that the their there they this to was we were what when where which who why will with would you your'.split(' '));
const aliases: Record<string, string[]> = {
  appeal: ['grievance'], grievance: ['complaint'], pto: ['leave'], sick: ['illness'],
  vacation: ['annual'], elected: ['elect', 'election'], elect: ['election', 'elected'],
  election: ['elected', 'elect'],
};

// AC’s Academic Affairs Manual uses “Faculty Performance Review” as the heading.
const topicPhrases = [
  ['faculty evaluation', 'faculty evaluations', 'evaluate faculty', 'faculty performance evaluation', 'faculty performance review'],
];

function containsPhrase(body: string, phrase: string) {
  return (' ' + body + ' ').includes(' ' + phrase + ' ');
}

export function tokens(value: string) {
  return value.toLowerCase().normalize('NFKC').match(/[a-z0-9]+/g) ?? [];
}

function normal(word: string) {
  if (word.length > 5 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 4 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

const index = corpus.passages.map(passage => {
  const words = tokens(passage.text);
  const body = words.join(' ');
  const terms = new Map<string, number>();
  for (const word of words.map(normal)) terms.set(word, (terms.get(word) ?? 0) + 1);
  const title = documents.find(doc => doc.id === passage.doc)?.title ?? '';
  const headings = new Set(tokens(title + ' ' + passage.locator).map(normal));
  return { passage, terms, body, headings };
});

const frequency = new Map<string, number>();
for (const row of index) {
  for (const word of row.terms.keys()) frequency.set(word, (frequency.get(word) ?? 0) + 1);
}

export function search(query: string, documentId = 'all', ask = false): Match[] {
  const raw = tokens(query);
  const meaningful = raw.filter(word => !stop.has(word)).map(normal);
  const queryTerms = [...new Set(meaningful.length || ask ? meaningful : raw.map(normal))].slice(0, 20);
  if (!queryTerms.length) return [];
  const phrase = raw.join(' ');
  const requestedTopic = ask ? topicPhrases.find(labels => labels.some(label => containsPhrase(phrase, label))) : undefined;
  const matches: Match[] = [];
  for (const { passage, terms, body, headings } of index) {
    if (documentId !== 'all' && passage.doc !== documentId) continue;
    const exactPhrase = raw.length > 1 && containsPhrase(body, phrase);
    const topicMatch = requestedTopic?.some(label => containsPhrase(body, label)) ?? false;
    const leadingTopic = topicMatch && requestedTopic?.some(label => body.startsWith(label + ' '));
    let score = (exactPhrase ? 10 : 0) + (topicMatch ? 12 : 0) + (leadingTopic ? 12 : 0);
    let covered = 0;
    for (const word of queryTerms) {
      const count = terms.get(word) ?? 0;
      if (count || headings.has(word)) {
        covered += 1;
        score += Math.log(1 + index.length / (1 + (frequency.get(word) ?? 0))) * (1 + Math.log1p(count)) + (headings.has(word) ? 1 : 0);
      } else if (ask && aliases[word]?.some(alias => terms.has(normal(alias)))) {
        covered += 0.5;
        score += 0.5;
      }
    }
    if (exactPhrase || topicMatch || (!requestedTopic && covered >= (ask ? Math.max(1, Math.ceil(queryTerms.length * 0.55)) : queryTerms.length))) {
      matches.push({ passage, score: score * (0.5 + covered / queryTerms.length) });
    }
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, 30);
}

export function boardSearchUrl(query: string) {
  return 'https://pol.tasb.org/PolicyOnline/SearchResults/?key=1003&query=' + encodeURIComponent(query.trim());
}

export function evidenceFor(question: string, documentId = 'all') {
  const seen = new Set<string>();
  return search(question, documentId, true).filter(({ passage }) => {
    const key = passage.doc + ' ' + passage.locator;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, 4).map(({ passage }) => passage);
}

export function parseSelection(text: string, count: number): number[] {
  const choice = text.trim();
  if (!/^[1-4](?:\s*,\s*[1-4])?$/.test(choice)) return [];
  const selected = [...new Set(choice.split(',').map(Number))];
  return selected.every(index => index <= count) ? selected.map(index => index - 1) : [];
}
