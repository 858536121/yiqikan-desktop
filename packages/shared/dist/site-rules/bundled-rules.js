export const BUNDLED_SITE_RULES = [
    {
        "schemaVersion": 5,
        "id": "kanju-search-playback",
        "version": 8,
        "engineMajor": 5,
        "platforms": [
            "ios",
            "android",
            "extension"
        ],
        "clientVersions": {
            "min": "1.0.0",
            "max": "99.99.99"
        },
        "priority": 30,
        "match": {
            "hosts": [
                "kanju.ai"
            ],
            "numericHosts": [
                {
                    "prefix": "kanju",
                    "suffix": "com",
                    "minDigits": 1,
                    "maxDigits": 6
                }
            ],
            "pathPrefixes": [
                "/"
            ]
        },
        "mode": "active",
        "capabilities": {
            "roomNavigation": {
                "entryHosts": [
                    "kanju.ai"
                ],
                "localPaths": [
                    "/route-entry.html",
                    "/route-smart-entry.html",
                    "/route-transfer",
                    "/route-transfer.html"
                ],
                "direct": {
                    "host": "kanju99.com",
                    "readySelector": "textarea.movie-composer-text-input"
                }
            },
            "title": {
                "selectors": [
                    "h1"
                ],
                "maxChars": 200
            },
            "playbackPage": {
                "event": "movie-search-playback-session-updated",
                "fields": {
                    "active": "active",
                    "id": "variantId",
                    "title": "title",
                    "episode": "episode"
                },
                "idPrefix": "av_",
                "privatePathPrefixes": [
                    "/session/"
                ],
                "playerPathPrefix": "/player/",
                "episodeQuery": "episode",
                "episodeLabel": {
                    "prefix": "第",
                    "suffix": "集"
                },
                "selectedEpisode": {
                    "selectors": [
                        ".movie-episode-quick-tab.movie-button-primary",
                        ".movie-episode-grid button.movie-button-primary"
                    ],
                    "maxChars": 120
                },
                "episodeDirectory": {
                    "expandSelector": "button.movie-episode-expand-button",
                    "dialogSelector": "[role=\"dialog\"]",
                    "listSelector": ".movie-variety-directory-scroll",
                    "closeSelector": "button.movie-player-expanded-panel-close",
                    "episodeSelector": "button[role=\"listitem\"][title]",
                    "tabSelector": "button[role=\"tab\"][aria-selected]",
                    "moreSelector": "button",
                    "moreLabel": "查看更多"
                }
            }
        }
    }
];
//# sourceMappingURL=bundled-rules.js.map