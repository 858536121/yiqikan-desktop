export declare const ARCADE_GAMES: ({
    id: string;
    activity: string;
    title: string;
    released: string;
} | {
    id: string;
    activity: string;
    title: string;
    released?: undefined;
})[];
export declare function wantsLandscapeGame(url?: string | null): boolean;
export declare function isArcadeLobbyUrl(url?: string | null): boolean;
