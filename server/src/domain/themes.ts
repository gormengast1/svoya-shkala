// О чём фильм и какой он: ключевые слова TMDB (по-английски, их тысячи) складываем
// в несколько десятков тем и настроений. Незнакомое слово пропускаем, догадок нет.

export const THEMES: Record<string, readonly string[]> = {
  'Одиночество': ['loneliness', 'isolation', 'solitude', 'lonely man', 'lonely woman', 'alienation', 'urban isolation', 'social isolation'],
  'Взросление': ['coming of age', 'teenager', 'adolescence', 'childhood', 'growing up', 'teenage girl', 'teenage boy', 'youth', 'high school', 'loss of innocence'],
  'Семья': ['family', 'family relationships', 'dysfunctional family', 'family conflict', 'siblings', 'sibling relationship', 'family secrets', 'family drama', 'brother brother relationship', 'sister sister relationship', 'brother sister relationship'],
  'Родители и дети': ['father son relationship', 'mother daughter relationship', 'father daughter relationship', 'mother son relationship', 'parent child relationship', 'motherhood', 'fatherhood', 'single mother', 'single father', 'parenting', 'pregnancy'],
  'Дружба': ['friendship', 'male friendship', 'female friendship', 'best friend', 'friends', 'unlikely friendship', 'childhood friends'],
  'Любовь': ['love', 'falling in love', 'love triangle', 'first love', 'forbidden love', 'romance', 'unrequited love', 'star crossed lovers', 'love affair', 'summer romance'],
  'Брак и измена': ['marriage', 'infidelity', 'extramarital affair', 'divorce', 'adultery', 'marriage crisis', 'unfaithfulness', 'husband wife relationship', 'jealousy'],
  'Утрата': ['grief', 'loss of loved one', 'mourning', 'death', 'loss of child', 'death of child', 'widow', 'widower', 'funeral', 'dying and death', 'terminal illness', 'loss of husband', 'loss of wife', 'death of father', 'death of mother'],
  'Память и прошлое': ['memory', 'flashback', 'nostalgia', 'amnesia', 'past', 'memory loss', 'dark past', 'childhood memory', 'trauma', 'childhood trauma'],
  'Кто я': ['identity', 'identity crisis', 'self-discovery', 'existentialism', 'double life', 'doppelgänger', 'secret identity', 'midlife crisis', 'existential crisis', 'meaning of life'],
  'Безумие': ['insanity', 'madness', 'mental illness', 'paranoia', 'obsession', 'schizophrenia', 'psychosis', 'hallucination', 'nervous breakdown', 'mental breakdown', 'depression', 'psychiatric hospital', 'mental institution', 'split personality'],
  'Месть': ['revenge', 'vengeance', 'vigilante', 'rape and revenge', 'retribution'],
  'Преступление': ['murder', 'heist', 'gangster', 'mafia', 'robbery', 'bank robbery', 'organized crime', 'serial killer', 'hitman', 'criminal', 'crime family', 'yakuza', 'thief', 'con artist', 'drug dealer', 'kidnapping'],
  'Расследование': ['investigation', 'detective', 'private detective', 'murder investigation', 'police', 'whodunit', 'mystery', 'police detective', 'missing person', 'journalist', 'investigative journalism', 'conspiracy'],
  'Власть и политика': ['politics', 'corruption', 'dictatorship', 'political thriller', 'totalitarianism', 'revolution', 'fascism', 'propaganda', 'government', 'political satire', 'communism', 'authoritarianism', 'surveillance', 'censorship'],
  'Деньги и классы': ['class differences', 'social class', 'poverty', 'wealth', 'capitalism', 'greed', 'class struggle', 'working class', 'money', 'rich poor', 'inequality', 'unemployment', 'social commentary', 'class prejudice', 'social satire'],
  'Война': ['war', 'world war ii', 'world war i', 'vietnam war', 'soldier', 'anti war', 'holocaust (shoah)', 'cold war', 'civil war', 'nazi', 'army', 'war crimes', 'prisoner of war', 'nuclear war'],
  'Выживание': ['survival', 'post-apocalyptic future', 'apocalypse', 'survivor', 'natural disaster', 'wilderness', 'stranded', 'zombie', 'survival horror', 'pandemic', 'disaster', 'shipwreck'],
  'Дорога': ['road trip', 'journey', 'road movie', 'on the road', 'travel', 'on the run', 'train', 'voyage', 'odyssey', 'quest'],
  'Чужая страна': ['immigrant', 'immigration', 'refugee', 'culture clash', 'exile', 'immigrant experience', 'illegal immigration', 'expatriate', 'diaspora', 'foreigner'],
  'Большой город': ['new york city', 'city life', 'paris, france', 'tokyo, japan', 'los angeles, california', 'london, england', 'hong kong', 'big city', 'neighborhood', 'nightlife', 'city'],
  'Маленький город': ['small town', 'village', 'rural area', 'countryside', 'farm', 'small community', 'island', 'provincial life', 'farmer', 'rural life'],
  'Вера': ['religion', 'faith', 'catholic church', 'priest', 'christianity', 'god', 'catholicism', 'nun', 'spirituality', 'cult', 'islam', 'buddhism', 'crisis of faith', 'bible'],
  'Искусство': ['artist', 'painter', 'art', 'writer', 'musician', 'theatre', 'theater', 'poet', 'actor', 'actress', 'music', 'dance', 'ballet', 'singer', 'author', 'novelist', 'pianist', 'jazz', 'photographer', 'creative process'],
  'Кино о кино': ['filmmaking', 'film director', 'hollywood', 'movie business', 'metafiction', 'film industry', 'behind the scenes', 'film in film', 'cinema', 'movie star', 'meta film', 'cinephilia'],
  'Технологии': ['artificial intelligence (a.i.)', 'robot', 'android', 'cyberpunk', 'virtual reality', 'internet', 'computer', 'technology', 'cyborg', 'hacker', 'social media', 'scientist'],
  'Космос': ['space', 'outer space', 'spacecraft', 'astronaut', 'alien', 'space travel', 'extraterrestrial', 'alien invasion', 'alien life-form', 'space opera', 'spaceship', 'planet'],
  'Время': ['time travel', 'time loop', 'alternate reality', 'parallel universe', 'parallel world', 'nonlinear timeline', 'time', 'alternate history', 'alternate timeline', 'future'],
  'Антиутопия': ['dystopia', 'dystopian future', 'oppression', 'near future', 'post-apocalypse', 'corporate power'],
  'Сверхъестественное': ['supernatural', 'ghost', 'demon', 'witch', 'vampire', 'haunted house', 'magic', 'curse', 'possession', 'demonic possession', 'occult', 'folk horror', 'witchcraft', 'monster', 'haunting', 'exorcism', 'folklore'],
  'Тело': ['body horror', 'cannibal', 'cannibalism', 'disability', 'eating disorder', 'mutation', 'transformation', 'disease', 'illness', 'body transformation', 'surgery', 'beauty standards'],
  'Женская судьба': ['female protagonist', 'feminism', 'patriarchy', 'misogyny', 'women\'s rights', 'female empowerment', 'sexism', 'woman in peril', 'abortion', 'feminist', 'sexism in society', 'gender roles'],
  'ЛГБТ': ['lgbt', 'lgbtq+', 'gay theme', 'lesbian relationship', 'gay', 'queer', 'transgender', 'gay relationship', 'homophobia', 'lesbian', 'homosexuality', 'bisexuality', 'gay romance'],
  'Работа': ['workplace', 'office', 'labor strike', 'work', 'boss', 'burnout', 'workplace comedy', 'factory worker', 'job', 'employer employee relationship', 'waitress', 'chef', 'business'],
  'Суд и вина': ['courtroom', 'trial', 'guilt', 'prison', 'injustice', 'lawyer', 'justice', 'redemption', 'courtroom drama', 'moral dilemma', 'morality', 'wrongful conviction', 'prisoner', 'death penalty'],
  'Природа': ['nature', 'environment', 'climate change', 'animal', 'ocean', 'forest', 'sea', 'ecology', 'dog', 'environmentalism', 'mountain', 'desert', 'human animal relationship', 'horse'],
  'Старость': ['old age', 'aging', 'elderly', 'dementia', 'alzheimer\'s disease', 'retirement', 'old man', 'old woman', 'grandparent grandchild relationship', 'mortality'],
};

export const MOODS: Record<string, readonly string[]> = {
  'тревожное': ['anxious', 'tense', 'suspenseful', 'nervous', 'ominous', 'foreboding', 'urgent', 'frantic', 'sinister', 'suspense', 'horrified', 'ghoulish', 'unsettling'],
  'задумчивое': ['reflective', 'introspective', 'thoughtful', 'philosophical', 'contemplative', 'meditative', 'ambiguous', 'complex', 'slow cinema'],
  'грустное': ['melancholy', 'somber', 'depressing', 'tragic', 'tragedy', 'hopeless', 'disheartening', 'distressing', 'desperate', 'sadness', 'bittersweet'],
  'тёплое': ['comforting', 'hopeful', 'gentle', 'empathetic', 'sentimental', 'heartwarming', 'inspirational', 'earnest', 'sincere', 'feel good', 'feelgood', 'compassionate'],
  'весёлое': ['amused', 'hilarious', 'playful', 'lighthearted', 'cheerful', 'joyful', 'joyous', 'whimsical', 'witty', 'farcical', 'exuberant', 'slapstick comedy', 'screwball comedy'],
  'едкое': ['cynical', 'satire', 'satirical', 'sarcastic', 'ironic', 'dark comedy', 'black humor', 'provocative', 'dark humor', 'mean spirited', 'critical', 'irreverent'],
  'жёсткое': ['aggressive', 'angry', 'cruel', 'shocking', 'intense', 'violence', 'brutality', 'gore', 'callous', 'forceful', 'gruesome', 'extreme violence'],
  'нежное': ['romantic', 'adoring', 'loving', 'intimate', 'tender', 'affectionate', 'tenderness'],
  'странное': ['absurd', 'surreal', 'surrealism', 'bewildered', 'baffled', 'dreamlike', 'absurdism', 'mysterious', 'surrealist', 'psychedelic', 'confused', 'dream sequence'],
  'ностальгическое': ['nostalgic', 'wistful', 'nostalgia'],
  'захватывающее': ['exhilarated', 'awestruck', 'epic', 'bold', 'audacious', 'vibrant', 'wonder', 'grand', 'powerful', 'exciting', 'euphoric'],
};

const invert = (groups: Record<string, readonly string[]>) => {
  const m = new Map<string, string[]>();
  for (const [name, words] of Object.entries(groups)) for (const w of words) m.set(w, [...(m.get(w) ?? []), name]);
  return m;
};
const themeOf = invert(THEMES);
const moodOf = invert(MOODS);

const pick = (m: Map<string, string[]>, words: readonly string[]) => [...new Set(words.flatMap((w) => m.get(w.trim().toLowerCase()) ?? []))];
export const themesOf = (words: readonly string[]) => pick(themeOf, words);
export const moodsOf = (words: readonly string[]) => pick(moodOf, words);
