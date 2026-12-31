import { isTrustedActivityUrl } from './activity';
// IDs used by the lobby, the room activity bridge and the admin report.
export const ARCADE_GAMES = [
    { id: 'hide-shoot', activity: 'hide-shoot', title: '微缩躲猫猫', released: '2026-12-14T10:31:00+08:00' },
    { id: 'snake', activity: 'snake-arena', title: '贪吃蛇大作战' },
    { id: 'fishing', activity: 'fishing-arena', title: '一起捕鱼' },
    { id: 'gomoku', activity: 'gomoku', title: '双人五子棋' },
    { id: 'draw-guess', activity: 'draw-guess', title: '你画我猜' },
    { id: 'piano', activity: 'dual-piano', title: '星空双人钢琴' },
    { id: 'study-room', activity: 'study-room', title: '一起自习室' },
    { id: 'telepathy', activity: 'telepathy-quiz', title: '懂TA挑战' },
    { id: 'fireworks', activity: 'fireworks', title: '一起放烟花' },
    { id: 'light-shadow', activity: 'light-shadow', title: '异起冒险 · 光与影' },
];
export function wantsLandscapeGame(url) {
    if (!url || !isTrustedActivityUrl(url))
        return false;
    const parsed = new URL(url);
    return /^\/apps\/v\/[a-z0-9_-]+\/[1-9]\d*\/?$/.test(parsed.pathname)
        && parsed.searchParams.get('orientation') === 'landscape';
}
export function isArcadeLobbyUrl(url) {
    if (!url || !isTrustedActivityUrl(url))
        return false;
    return /^\/apps(?:\/index\.html)?\/?$/.test(new URL(url).pathname);
}
//# sourceMappingURL=arcade.js.map