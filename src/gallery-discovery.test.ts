import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { customAdapter } from './bot-custom';
import { initialState } from './engine';
import {
  challengeFor, coverFrames, discover, emptyFilter, favorite, hasFrames, viewed, type Library,
} from './gallery-discovery';
import { galleryKey, projectProfile, validateCatalog, type GalleryEntry } from './gallery-format';
import { challengeProgress } from './gallery-session';
import { sameCell, validateProject, type GameState, type Move, type Project } from './model';

const entries = validateCatalog(JSON.parse(readFileSync(new URL('../public/gallery/index.json', import.meta.url), 'utf8'))).entries;
const entry = (id: string) => entries.find(e => e.id === id && e.revision === 1)!;
const projectFor = (e: GalleryEntry) => validateProject(JSON.parse(readFileSync(
  new URL('../public/gallery/' + galleryKey(e) + '/project.json', import.meta.url), 'utf8',
)));
const emptyShelf: Library = { favorites: [], recent: [] };

describe('gallery discovery', () => {
  const first = { ...entry('hex'), title: 'Beta', publishedAt: '2026-01-01' };
  const update = { ...first, revision: 2, publishedAt: '2026-03-01' };
  const other = { ...entry('football'), title: 'Alpha', publishedAt: '2026-02-01' };
  const versions = [update, other, first];

  it('tracks favorites by work and recent games by exact revision, without mutating the shelf', () => {
    const starred = favorite(emptyShelf, first.id);
    expect(discover(versions, '我的收藏', emptyFilter, starred)).toEqual([update]);
    expect(favorite(starred, first.id)).toEqual(emptyShelf);
    const shelf = [first, update, other, first].reduce(viewed, starred);
    expect(shelf.recent).toEqual(['hex/v1', 'football/v1', 'hex/v2']);
    const withMissing = { ...shelf, recent: ['removed/v1', ...shelf.recent] };
    expect(discover(versions, '最近游玩', { ...emptyFilter, sort: '名称排序' }, withMissing)).toEqual([first, other, update]);
    expect(discover(versions, '最近游玩', { ...emptyFilter, layout: '六边形' }, shelf)).toEqual([first, update]);
    expect(starred.recent).toEqual([]);
    expect(emptyShelf.favorites).toEqual([]);
  });

  it('limits recent history to the 50 most recently played releases', () => {
    const shelf = Array.from({ length: 55 }, (_, i) => ({ ...first, revision: i + 1 })).reduce(viewed, emptyShelf);
    expect(shelf.recent).toHaveLength(50);
    expect(shelf.recent.at(0)).toBe('hex/v55');
    expect(shelf.recent.at(-1)).toBe('hex/v6');
  });

  it('sorts by first publication, latest update or name while showing only current versions', () => {
    const list = (sort: string) => discover(versions, '全部作品', { ...emptyFilter, sort }, emptyShelf);
    expect(list('最新发布')).toEqual([other, update]);
    expect(list('最近更新')).toEqual([update, other]);
    expect(list('名称排序')).toEqual([other, update]);
    expect(discover(versions, '精选推荐', emptyFilter, emptyShelf)).toEqual([update]);
  });

  it('intersects tokenized search, mechanics, category, difficulty, time, layout and rule type', () => {
    const filter = {
      ...emptyFilter, query: '  hEX   nASh  六边形 ', tag: '连接', category: '抽象策略',
      level: '简单', duration: '6–15 分钟', layout: '六边形', method: '脚本规则',
    };
    expect(discover(entries, '全部作品', filter, emptyShelf)).toEqual([entry('hex')]);
    for (const [key, value] of Object.entries({
      query: 'hex 不存在', tag: '吃子', category: '原创棋类', level: '困难',
      duration: '5 分钟内', layout: '异形', method: '可视化规则',
    })) {
      expect(discover(entries, '全部作品', { ...filter, [key]: value }, emptyShelf), key).toEqual([]);
    }
  });

  it('puts exact duration boundaries in one time band and still lists unprofiled works', () => {
    const times = [5, 6, 15, 16, 30, 31].map(minutes => ({ ...first, id: 'test-' + minutes, profile: { minutes } }));
    const catalog = [...times, { ...other, profile: undefined }];
    const find = (duration: string) => discover(catalog, '全部作品', { ...emptyFilter, duration }, emptyShelf)
      .map(e => e.profile?.minutes).sort((a, b) => a! - b!);
    expect(find('')).toHaveLength(7);
    expect(find('5 分钟内')).toEqual([5]);
    expect(find('6–15 分钟')).toEqual([6, 15]);
    expect(find('16–30 分钟')).toEqual([16, 30]);
    expect(find('30 分钟以上')).toEqual([31]);
  });

  it('keeps challenges pinned and searchable by puzzle title even when a new release appears', () => {
    const next = { ...entry('shock-chess'), revision: 2 };
    const list = discover([...entries, next], '残局挑战', emptyFilter, emptyShelf);
    expect(list.map(galleryKey).sort()).toEqual(['shock-chess/v1']);
    expect(challengeFor(next)).toBeUndefined();
    expect(discover(list, '残局挑战', { ...emptyFilter, query: '一震成线' }, emptyShelf)).toEqual([entry('shock-chess')]);
  });
});

// Only exercise the checked-in rules. The adapter runs a known module, never a catalog-supplied script.
function rules(project: Project) {
  const code = readFileSync(new URL('../scripts/rules/shock.js', import.meta.url), 'utf8');
  expect(project.rules.code.replaceAll('\r\n', '\n')).toBe(code.replaceAll('\r\n', '\n'));
  return customAdapter({ ...project, rules: { ...project.rules, code } });
}

async function legalMoves(adapter: ReturnType<typeof rules>, state: GameState) {
  const moves: Move[] = [];
  for await (const move of adapter.moves(state, () => {})) moves.push(move);
  return moves;
}

describe('playable gallery examples', () => {
  it('shock-chess opens with playable moves and a valid reply', async () => {
    const e = entry('shock-chess'), p = projectFor(e), adapter = rules(p);
    expect(projectProfile(p, e.profile)).toEqual(e.profile);
    const start = initialState(p);
    expect(start.winner).toBeNull();
    const moves = await legalMoves(adapter, start);
    expect(moves.length).toBeGreaterThan(0);
    const next = await adapter.play(start, moves[0]);
    expect(next.winner).toBeNull();
    expect((await legalMoves(adapter, next)).length).toBeGreaterThan(0);
  });

});

describe('curated puzzles and covers', () => {
  function puzzle(id: string) {
    const e = entry(id), challenge = challengeFor(e)!;
    const project = validateProject({ ...projectFor(e), pieces: challenge.pieces });
    const start = initialState(project);
    expect(start.winner).toBeNull();
    return { project, start, limit: challenge.limit, adapter: rules(project) };
  }

  it('solves 一震成线 in one move using displacement', async () => {
    const { start, limit, adapter } = puzzle('shock-chess');
    expect(start.turn).toBe('black');
    const winning = [];
    for await (const move of adapter.moves(start, () => {})) {
      const next = await adapter.play(start, move);
      if (challengeProgress(start, next, limit).passed) winning.push(next.data.lastAction);
    }
    expect(winning).toEqual(['shock']);
  });

  it('uses only known, non-overlapping pieces on playable squares in each preview frame', () => {
    const animated = entries.filter(hasFrames);
    expect(animated.map(galleryKey)).toEqual(expect.arrayContaining(['hex/v1', 'wrestle-chess/v1', 'shock-chess/v1', 'sansi/v1']));
    for (const e of animated) {
      const p = projectFor(e), frames = coverFrames(e, p);
      const outside = p.regions.filter(r => r.tag === 'board-void').flatMap(r => r.cells);
      expect(frames.length).toBeGreaterThan(1);
      for (const pieces of frames) {
        expect(pieces.length).toBeGreaterThan(0);
        expect(validateProject({ ...p, pieces }).pieces).toEqual(pieces);
        expect(pieces.some(pc => outside.some(c => sameCell(c, pc)))).toBe(false);
      }
      expect(coverFrames(e, { ...p, id: 'different-game' })).toEqual([]);
    }
  });
});
