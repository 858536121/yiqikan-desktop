export const BUNDLED_SITE_RULES = [
    {
        "schemaVersion": 10,
        "id": "kanju-search-playback",
        "version": 10,
        "engineMajor": 10,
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
            },
            "playbackSource": {
                "event": "movie-search-playback-session-updated",
                "idField": "playbackGroupId",
                "activeField": "active",
                "badgeSelector": "button.react-player-panel-trigger",
                "badgeRequireSelector": ".react-player-panel-trigger-status",
                "badgeLabelSelector": ".truncate",
                "openSelector": "button.movie-action-fit",
                "openLabel": "换源",
                "dialogSelector": "[role=\"dialog\"]",
                "optionSelector": "button.react-player-line-option",
                "optionLabelSelector": ".react-player-line-title",
                "activeSelector": ".is-active",
                "closeSelector": "button.movie-player-expanded-panel-close",
                "maxChars": 80
            },
            "pageCleanup": {
                "hideSelectors": [
                    ".movie-player-info-flip-back",
                    ".movie-player-info-flip-more",
                    ".movie-player-info-fixed-grid",
                    ".movie-player-top-grid-ad",
                    ".movie-content-grid-ad"
                ],
                "dismissSelectors": [
                    ".movie-player-info-flip.is-flipped .movie-player-info-ad-return"
                ],
                "unlockScroll": false
            }
        }
    },
    {
        "schemaVersion": 10,
        "id": "souju-search-playback",
        "version": 3,
        "engineMajor": 10,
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
                "souju.ai",
                "www.souju.ai",
                "bpz8.com",
                "www.bpz8.com"
            ],
            "pathPrefixes": [
                "/"
            ]
        },
        "mode": "active",
        "capabilities": {
            "roomNavigation": {
                "entryHosts": [
                    "souju.ai"
                ],
                "localPaths": [
                    "/route-entry.html",
                    "/route-smart-entry.html",
                    "/route-transfer",
                    "/route-transfer.html"
                ],
                "direct": {
                    "host": "bpz8.com",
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
            },
            "playbackSource": {
                "event": "movie-search-playback-session-updated",
                "idField": "playbackGroupId",
                "activeField": "active",
                "badgeSelector": "button.react-player-panel-trigger",
                "badgeRequireSelector": ".react-player-panel-trigger-status",
                "badgeLabelSelector": ".truncate",
                "openSelector": "button.movie-action-fit",
                "openLabel": "换源",
                "dialogSelector": "[role=\"dialog\"]",
                "optionSelector": "button.react-player-line-option",
                "optionLabelSelector": ".react-player-line-title",
                "activeSelector": ".is-active",
                "closeSelector": "button.movie-player-expanded-panel-close",
                "maxChars": 80
            },
            "pageCleanup": {
                "hideSelectors": [
                    ".movie-player-info-flip-back",
                    ".movie-player-info-flip-more",
                    ".movie-player-info-fixed-grid",
                    ".movie-player-top-grid-ad",
                    ".movie-content-grid-ad"
                ],
                "dismissSelectors": [
                    ".movie-player-info-flip.is-flipped .movie-player-info-ad-return"
                ],
                "unlockScroll": false
            }
        }
    },
    {
        "schemaVersion": 8,
        "id": "tencent-video-playback",
        "version": 2,
        "engineMajor": 8,
        "platforms": [
            "ios",
            "android",
            "extension"
        ],
        "clientVersions": {
            "min": "1.0.0",
            "max": "99.99.99"
        },
        "priority": 20,
        "match": {
            "hosts": [
                "v.qq.com"
            ],
            "pathPrefixes": [
                "/x/cover/",
                "/x/page/"
            ]
        },
        "mode": "active",
        "capabilities": {
            "title": {
                "selectors": [
                    "div.intro-main div.intro-title[title]",
                    "div.intro-title[title]",
                    "h1"
                ],
                "attribute": "title",
                "maxChars": 200
            },
            "mediaCandidates": {
                "selectors": [
                    "div.txp_videos_container > video",
                    "#main-player video"
                ],
                "excludeWithin": [
                    ".txp_ad_control",
                    ".txp_ad_container",
                    ".txp_ad_layer"
                ]
            },
            "adState": {
                "visibleSelectors": [
                    ".txp_ad_control[data-role=\"creative-player-video-ad-control\"]",
                    ".txp_ad_container",
                    ".txp_ad_layer"
                ],
                "inactiveSelectors": [
                    ".txp_none"
                ],
                "maxDurationSec": 180
            },
            "episodeList": {
                "containerSelectors": [
                    "div.episode-list-container .episode-list",
                    ".episode-list"
                ],
                "itemSelectors": [
                    "div.episode-item"
                ],
                "activeSelectors": [
                    ".selected"
                ],
                "labelMode": "number-prefix",
                "titleAttribute": "title",
                "maxChars": 120
            },
            "playerContainer": {
                "selectors": [
                    "#main-player.main-player-container",
                    ".main-player-wrapper",
                    ".container-player",
                    "#player-component"
                ]
            },
            "urlIdentity": {
                "stripQueryParams": [
                    "ptag",
                    "start",
                    "from",
                    "fr",
                    "vid_from",
                    "second_share"
                ]
            },
            "viewport": {
                "minWidth": 1280,
                "allowZoom": true,
                "preferLandscapeBrowse": true
            },
            "pageCleanup": {
                "hideSelectors": [
                    ".site-fixed-tool",
                    ".fixed-tool",
                    ".mod_quick_pop",
                    ".txp_tip_download",
                    ".txp_client_banner",
                    ".download-client-guide",
                    ".pc-download-banner",
                    ".vip-guide-float"
                ],
                "unlockScroll": false
            }
        }
    },
    {
        "schemaVersion": 8,
        "id": "mgtv-video-playback",
        "version": 2,
        "engineMajor": 8,
        "platforms": [
            "ios",
            "android",
            "extension"
        ],
        "clientVersions": {
            "min": "1.0.0",
            "max": "99.99.99"
        },
        "priority": 20,
        "match": {
            "hosts": [
                "www.mgtv.com",
                "mgtv.com"
            ],
            "pathPrefixes": [
                "/b/"
            ]
        },
        "mode": "active",
        "capabilities": {
            "title": {
                "selectors": [
                    "h2.mgtv-player-aside-info__title",
                    "h1"
                ],
                "attribute": "title",
                "maxChars": 200
            },
            "mediaCandidates": {
                "selectors": [
                    "mango-kernel-layer .kernel-video-element video",
                    "#mgtv-player-wrap mango-kernel-layer video"
                ],
                "excludeWithin": [
                    "mango-ad-layer",
                    ".as_stage-item--video"
                ]
            },
            "adState": {
                "visibleSelectors": [
                    "video.as_paster_video",
                    ".as_stage-item--video",
                    ".as_video-modal_timer",
                    ".as_video-modal_ad-flag"
                ]
            },
            "episodeList": {
                "containerSelectors": [
                    ".mgtv-player-aside-image-selector__list",
                    ".mgtv-player-aside-video-selector"
                ],
                "itemSelectors": [
                    "button.mgtv-player-aside-image-selector__card"
                ],
                "activeSelectors": [
                    ".mgtv-player-aside-image-selector__card--active"
                ],
                "labelMode": "raw",
                "labelSelector": "span.mgtv-player-aside-image-selector__title",
                "titleAttribute": "title",
                "maxChars": 120
            },
            "playerContainer": {
                "selectors": [
                    "#mgtv-player-wrap",
                    ".mgtv-player-wrap-box",
                    "div.mango-player"
                ]
            },
            "urlIdentity": {
                "stripQueryParams": [
                    "_source_",
                    "fpa",
                    "fpos",
                    "lastp",
                    "scene",
                    "sob",
                    "cxid",
                    "from"
                ]
            },
            "viewport": {
                "minWidth": 1280,
                "allowZoom": true,
                "preferLandscapeBrowse": true
            },
            "pageCleanup": {
                "hideSelectors": [
                    ".mgtv-float-tools",
                    ".mango-float-bar",
                    ".mgtv-download-guide",
                    ".mgtv-client-guide",
                    ".mgtv-bottom-banner",
                    ".download-pc-guide"
                ],
                "unlockScroll": false
            }
        }
    },
    {
        "schemaVersion": 8,
        "id": "mgtv-browse-viewport",
        "version": 1,
        "engineMajor": 8,
        "platforms": [
            "ios",
            "android",
            "extension"
        ],
        "clientVersions": {
            "min": "1.0.0",
            "max": "99.99.99"
        },
        "priority": 10,
        "match": {
            "hosts": [
                "www.mgtv.com",
                "mgtv.com"
            ],
            "pathPrefixes": [
                "/"
            ]
        },
        "mode": "active",
        "capabilities": {
            "viewport": {
                "minWidth": 1280,
                "allowZoom": true,
                "preferLandscapeBrowse": false
            }
        }
    },
    {
        "schemaVersion": 8,
        "id": "iqiyi-video-playback",
        "version": 2,
        "engineMajor": 8,
        "platforms": [
            "ios",
            "android",
            "extension"
        ],
        "clientVersions": {
            "min": "1.0.0",
            "max": "99.99.99"
        },
        "priority": 20,
        "match": {
            "hosts": [
                "www.iqiyi.com",
                "iqiyi.com"
            ],
            "pathPrefixes": [
                "/v_"
            ]
        },
        "mode": "active",
        "capabilities": {
            "mediaCandidates": {
                "selectors": [
                    "div.iqp-player-videolayer video.inner-video",
                    "div.iqp-player-videolayer video",
                    "#outlayer video.inner-video"
                ],
                "excludeWithin": [
                    ".post-container",
                    ".adUIBox",
                    ".iqp-ad",
                    ".iqp-player-ad"
                ]
            },
            "adState": {
                "visibleSelectors": [
                    ".countdown-topright",
                    ".cd-time",
                    ".public-time",
                    ".know-detail.ad-clickable"
                ],
                "maxDurationSec": 180
            },
            "episodeList": {
                "containerSelectors": [
                    ".episode-container > div[data-ai-entity]"
                ],
                "itemSelectors": [
                    "div[data-ai-entity]"
                ],
                "activeSelectors": [
                    ".tvg-playing-icon"
                ],
                "labelMode": "number-prefix",
                "titleAttribute": "data-ai-entity",
                "maxChars": 120
            },
            "playerContainer": {
                "selectors": [
                    "#outlayer.iqp-player",
                    "div.iqp-player[data-player-hook=\"container\"]",
                    "#areaLeftContainer"
                ]
            },
            "urlIdentity": {
                "stripQueryParams": [
                    "qyTrace",
                    "vfrm",
                    "vfrmblk",
                    "vfrmrst",
                    "r_area",
                    "r_source",
                    "bkt",
                    "e",
                    "stype",
                    "from"
                ]
            },
            "viewport": {
                "minWidth": 1280,
                "allowZoom": true,
                "preferLandscapeBrowse": true
            },
            "pageCleanup": {
                "hideSelectors": [
                    ".qy-float-anchor",
                    ".float-tools",
                    ".qy-download-tip",
                    ".pc-client-guide",
                    ".client-download-bar",
                    ".iqp-client-guide",
                    ".qy-bottom-banner"
                ],
                "unlockScroll": false
            }
        }
    },
    {
        "schemaVersion": 8,
        "id": "iqiyi-browse-viewport",
        "version": 1,
        "engineMajor": 8,
        "platforms": [
            "ios",
            "android",
            "extension"
        ],
        "clientVersions": {
            "min": "1.0.0",
            "max": "99.99.99"
        },
        "priority": 10,
        "match": {
            "hosts": [
                "www.iqiyi.com",
                "iqiyi.com"
            ],
            "pathPrefixes": [
                "/"
            ]
        },
        "mode": "active",
        "capabilities": {
            "viewport": {
                "minWidth": 1280,
                "allowZoom": true,
                "preferLandscapeBrowse": false
            }
        }
    },
    {
        "schemaVersion": 9,
        "id": "android-desktop-platform",
        "version": 1,
        "engineMajor": 9,
        "platforms": [
            "android"
        ],
        "clientVersions": {
            "min": "1.0.0",
            "max": "99.99.99"
        },
        "priority": 10,
        "match": {
            "hosts": [
                "lsd999.com",
                "www.lsd999.com"
            ],
            "pathPrefixes": [
                "/"
            ]
        },
        "mode": "active",
        "capabilities": {
            "desktopEnvironment": {
                "navigatorPlatform": "MacIntel"
            }
        }
    }
];
//# sourceMappingURL=bundled-rules.js.map