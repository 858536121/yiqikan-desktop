import { createSiteIconScript } from './site-icon-script';
import { MEDIA_CONTEXT_SCRIPT } from '@yiqikan/shared';
import {
  FULLSCREEN_ACTION_BUTTON_SIZE, FULLSCREEN_HEADER_HEIGHT, FULLSCREEN_HUD_FADE_IN_MS, FULLSCREEN_HUD_FADE_OUT_MS,
  FULLSCREEN_PIP_ICON_SIZE, FULLSCREEN_PIP_RIGHT_INSET, IOS_PIP_ENTRY_TIMEOUT_MS, THEATER_STYLE_ID, THEATER_TARGET_CLASS,
} from '../webview/contracts';

// Runs in each document. Media stays in its original DOM tree; only styles change.
// Child documents relay through their actual parent iframe, never navigate the host.
export function createWebPlayerScript(session: string, siteRuleScript = ''): string {
  return (siteRuleScript ? siteRuleScript + '\n' : '') + MEDIA_CONTEXT_SCRIPT + '\n' + WEB_PLAYER_SCRIPT.replace('__SESSION_JSON__', JSON.stringify(session)) + '\n' + createSiteIconScript(session);
}

const WEB_PLAYER_SCRIPT = String.raw`
(function(session) {
  if (window.__yiqikanPlayer) { window.__yiqikanPlayer.attach(); return; }
  var root = window === window.top;
  var frameId = 'f-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  var nativePost = window.ReactNativeWebView && window.ReactNativeWebView.postMessage.bind(window.ReactNativeWebView);
  var children = new Map(), activeFrame = frameId, explicit = false;
  var selected = null, selectedSource = '', surface = null, cover = null;
  var changed = [], selectedListeners = [], controlsBefore = false, hosted = null, hostedChanges = [], hostedPlaceholder = null;
  var mode = 'inline', box = null, fullscreen = false, idle = null;
  var entries = new Map(), frameEntries = new Map(), sequence = 0, childWindow = null, lastPolicy = '', parentScale = 1;
  var entryAttentionShown = false, pendingEntryAttention = null;
  var iframeEntries=new Map(), mediaFrames=new Set(), frameChrome=null, passthrough=false;
  var theaterVideo=null, theaterChanges=[], theaterControlsBefore=false, nativeControlsReady=false;
  var pendingFullscreen=false;
  var embeddedPresentation=null, systemPipButton=null, pipVideo=null, pipRequestTimer=null;
  var pictureInPictureMode='picture-in-picture';
  function clearPendingFullscreen() {
    if(!pendingFullscreen)return;
    pendingFullscreen=false;
    var fallback=document.getElementById('${THEATER_STYLE_ID}');
    if(!fallback)return;
    fallback.remove();
    document.querySelectorAll('.${THEATER_TARGET_CLASS}').forEach(function(target) {
      target.classList.remove('${THEATER_TARGET_CLASS}');
    });
  }
  function updateTheaterControls() {
    if(theaterVideo)theaterVideo.controls=nativeControlsReady?false:theaterControlsBefore;
  }
  function restoreTheater() {
    if(theaterVideo && !theaterVideo.controls)theaterVideo.controls=theaterControlsBefore;
    undo(theaterChanges);theaterVideo=null;
    syncFullscreenGuard();
  }
  var layouts=new Map(), layoutSequence=0;
  var episodeSelector='.anthology-list-play a,.module-play-list a,.stui-content__playlist a,.myui-content__list a,.playlist a,.play-list a,.play_list a,.video-episode-card,.ep-item,.list-box .item,[data-yk-episode]';
  var clickedEpisode=null, mediaKey='', pendingEpisode=null, lastSourceToken='';
  var mediaContext=window.__yiqikanMediaContext,lastMediaContext=null;
  function label(node) {return mediaContext.label(node);}
  function episodeIdentity(value) {return mediaContext.identity(value);}
  function mediaStamp(video) {
    if(!video.__ykMediaStamp){video.__ykMediaStamp='v-'+Math.random().toString(36).slice(2);video.__ykMediaEpoch=0;video.addEventListener('emptied',function(){video.__ykMediaEpoch++;});}
    return video.__ykMediaStamp+':'+video.__ykMediaEpoch;
  }
  function episodeOptions() {
    return mediaContext.options();
  }
  function optionFor(target) {
    var options=episodeOptions();
    for(var n=target;n && n!==document.documentElement;n=n.parentElement)if(options.indexOf(n)>=0)return n;
    return null;
  }
  function currentEpisode() {
    var observed=mediaContext.currentEpisode();if(observed)return observed;
    if(clickedEpisode) return clickedEpisode;
    var nodes=episodeOptions();
    for(var i=0;i<nodes.length;i++) {
      var node=nodes[i];
      if(node.matches('.active,.on,.current,.selected,[aria-current="true"],[aria-current="page"]') || node.closest('li.active,li.on,li.current')) {
        var text=label(node);if(text)return {label:text,url:node.href || undefined};
      }
    }
    return undefined;
  }
  function sourceKey(value) {var h=2166136261;for(var i=0;i<value.length;i++){h^=value.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(36);}
  var biliSelection=null;
  var selectedBiliPage='';
  var biliSelectionTimeout=12000;
  function biliPage(url) {
    if(!/(^|\.)bilibili\.com$/.test(url.hostname)) return '';
    var match=url.pathname.match(/^\/(video\/BV[\da-z]+|bangumi\/play\/(?:ep|ss)\d+)\/?$/i);
    return match ? match[1]+'|'+(new URLSearchParams(url.search).get('p') || '1') : '';
  }
  function canConfirmBili() {
    return window.__isHost===true || window.__canNavigate===true;
  }
  function biliSelectionState(v,sourceToken,ready) {
    var intent=biliSelection;
    if(!intent) return;
    var page=biliPage(location);
    if(!canConfirmBili() || performance.now()>intent.deadline || (page!==intent.from && page!==intent.to)) {
      biliSelection=null;
      return;
    }
    // A link can update the URL and the stream in either order. While only
    // one has changed, neither video's clock belongs to the other page.
    if(intent.from) {
      if(page===intent.from) return sourceToken===intent.source ? undefined : 'waiting';
      if(sourceToken===intent.source) return 'waiting';
    }
    if(!ready || !v || !v.isConnected || v.readyState<2 || v.error || v.ended) return;
    if(intent.stamp) {
      if(v!==window.__yiqikanSelectedVideo || intent.stamp!==mediaStamp(v)) return;
    }
    if(v===window.__yiqikanSelectedVideo) selectedBiliPage=page;
    biliSelection=null;
    return 'confirmed';
  }
  function reportMedia(packet, current) {
    if(!root) return;
    var p=packet.payload, v=arguments.length>1 ? current : window.__yiqikanCurrentVideo && window.__yiqikanCurrentVideo();
    if(packet.frameId!==frameId && supplementalVideo(v)) v=null;
    var source=p.mediaSource || (v && (v.getAttribute('src') || v.currentSrc || v.src)) || '';
    if(!source) return;
    var sourceToken=sourceKey(source)+'|'+packet.frameId+'|'+(p.mediaVideoId || (v && mediaStamp(v)) || '');
    var ready=p.mediaReady !== undefined ? p.mediaReady : Boolean(v && v.readyState>=1 && !v.error);
    var selection=packet.frameId===frameId && biliSelectionState(v,sourceToken,ready);
    var confirmSelection=selection==='confirmed';
    if(selection==='waiting') ready=false;
    lastSourceToken=packet.frameId===frameId ? sourceToken : '';
    var context=mediaContext.read(null,{source:sourceToken,ready:ready,confirmSelection:confirmSelection});
    // SPA history may update after the new source is already ready. Native
    // navigation clears room media, so report its new page URL even if the
    // canonical content/source identity stayed the same.
    var key=context.key+'|'+context.ready+'|'+context.pageUrl+'|'+(context.source?(context.source.id||'')+':'+context.source.label:'');
    if(key!==mediaKey || confirmSelection) {
      mediaKey=key;lastMediaContext=context;
      emitNative({frameId:packet.frameId,payload:Object.assign({type:'MEDIA_CONTEXT'},context)});
    }
    return context.ready;
  }

  function iframeFor(source) {
    var frames = document.querySelectorAll('iframe');
    for (var i = 0; i < frames.length; i++) if (frames[i].contentWindow === source) return frames[i];
    return null;
  }
  function down(packet) {
    children.forEach(function(id, child) {
      if (iframeFor(child)) child.postMessage(Object.assign({channel:'yiqikan-player',session:session}, packet), '*');
      else children.delete(child);
    });
  }
  function up(packet) {
    if (!root) { window.parent.postMessage(Object.assign({channel:'yiqikan-player',session:session}, packet), '*'); return; }
    receive(packet, null);
  }
  function supplementalVideo(video) {
    return !!video && video !== window.__yiqikanSelectedVideo &&
      (!video.isConnected || !!video.getRootNode?.().host);
  }
  var supplementalFrame = null;
  function send(payload) {
    if(['SYNC_EVENT','VIDEO_FOUND','MEDIA_REALTIME_STATUS'].indexOf(payload.type)>=0) {
      var v=window.__yiqikanCurrentVideo && window.__yiqikanCurrentVideo();
      if(v){payload.mediaSource=v.getAttribute('src') || v.currentSrc || v.src || '';payload.mediaReady=v.readyState>=1 && !v.error;payload.mediaVideoId=mediaStamp(v);}
    }
    up({kind:'event',frameId:frameId,payload:payload,supplemental:payload.type==='VIDEO_FOUND' && supplementalVideo(v)});
  }
  function emitNative(packet) {
    var payload=packet.payload;
    // Embedded player documents often have a generic vendor title. Keep the
    // surrounding film page's title when forwarding their media to the HUD.
    if(packet.frameId!==frameId && document.title) {
      if(payload.type==='PLAYER_SELECTED' || payload.type==='VIDEO_FOUND') payload=Object.assign({},payload,{title:document.title});
      if(payload.type==='SYNC_EVENT' && payload.payload) payload=Object.assign({},payload,{payload:Object.assign({},payload.payload,{videoTitle:document.title})});
    }
    if (nativePost) nativePost(JSON.stringify({type:'WEB_PLAYER_MESSAGE',session:session,documentId:frameId,frameId:packet.frameId,payload:payload}));
  }
  function selectFrame(id) {
    activeFrame = id; explicit = true;
    window.__yiqikanInactiveFrame=id!==frameId;
    down({kind:'active',frameId:id});
    if(id!==frameId && window.__yiqikanSelectedVideo) window.__yiqikanSelectedVideo.pause();
    if (id !== frameId && selected) restore(false);
    if (id !== frameId && window.__resetVideoSync) window.__resetVideoSync();
  }
  function receive(packet, source) {
    if (packet.kind === 'register') {
      var previous=source && children.get(source);
      if (source) {
        if(previous && previous!==packet.frameId && (previous===activeFrame || source===childWindow)) expireFrame();
        frameEntries.forEach(function(candidate,key) { if(candidate.source===source) { candidate.button.remove(); frameEntries.delete(key); } });
        children.set(source, packet.frameId);
      }
      lastPolicy = ''; policy();
      up({kind:'event',frameId:frameId,payload:{type:'PLAYER_FRAME_READY',previousFrameId:previous,registeredFrameId:packet.frameId}});
      return;
    }
    if (packet.kind === 'event') {
      var p = packet.payload;
      if (!p || typeof p.type !== 'string') return;
      var childEvents=['SYNC_EVENT','MEDIA_REALTIME_STATUS','VIDEO_FOUND','REQUEST_RESYNC','REQUEST_FULLSCREEN','EXIT_FULLSCREEN','TOGGLE_FULLSCREEN','TOGGLE_CONTROLS','TOUCH_INTERACT','HOST_ONLY_WARNING','TOAST','LOG','FOUND_IFRAME','PLAYER_CANDIDATE','PLAYER_SELECTED','PLAYER_PRESENTATION','PLAYER_DRAG','PLAYER_RESIZE','PLAYER_RELEASED','PLAYER_EXPIRED','PLAYER_FRAME_READY','PLAYER_CONTROL','PICTURE_IN_PICTURE','REQUEST_PICTURE_IN_PICTURE','BACKGROUND_PLAYBACK_PAUSED'];
      if(source && childEvents.indexOf(p.type)<0 && !(p.type==='TAKEOVER_PROBE' && window.__takeoverProbe)) return;
      if (p.type === 'PLAYER_SELECTED') {
        removeFrameChrome(); passthrough=false;
        selectFrame(packet.frameId);
        childWindow = source;
        if (source) { box=defaultBox(p.ratio); showIframe(source, 'float'); }
      }
      if (p.type === 'PLAYER_PRESENTATION' && source) showIframe(source, passthrough && p.mode==='inline'?'float':p.mode);
      if (p.type === 'PLAYER_DRAG' && source) moveHosted(p.dx, p.dy, p.end);
      if (p.type === 'PLAYER_RESIZE' && source) resizeHosted(p);
      if(p.type==='PLAYER_FRAME_READY' && p.previousFrameId && p.registeredFrameId!==p.previousFrameId) {
        frameEntries.forEach(function(candidate,key) { if(key.indexOf(p.previousFrameId+':')===0) { candidate.button.remove(); frameEntries.delete(key); } });
        if(p.previousFrameId===activeFrame) expireFrame();
      }
      if (root && p.type === 'PLAYER_CANDIDATE' && source) {
        var key=packet.frameId+':'+p.id, candidate=frameEntries.get(key);
        if(!candidate) {
          var entry=entryButton(function() {
            if (window.__yiqikanLandscapeBrowse) {
              activeFrame = packet.frameId;
              send({ type: 'REQUEST_FULLSCREEN' });
              return;
            }
            down({kind:'command',frameId:packet.frameId,method:'select',value:p.id});
          });
          document.documentElement.appendChild(entry);
          candidate={button:entry,source:source}; frameEntries.set(key,candidate);
        }
        candidate.ready=p.ready; candidate.visible=p.visible; candidate.playable=p.playable;
      }
      if (p.type === 'PLAYER_RELEASED' && packet.frameId !== activeFrame) return;
      if (p.type === 'PLAYER_RELEASED' && source) restoreHosted();
      if(p.type==='VIDEO_FOUND') {
        mediaFrames.add(packet.frameId);
        if(passthrough && source===childWindow) selectFrame(packet.frameId);
        var topVideo = window.__yiqikanCurrentVideo && window.__yiqikanCurrentVideo();
        // A routed player takes precedence over a top-page shadow/hidden preview.
        // A supplemental child must not steal control from a regular sibling.
        var childCanLead = packet.supplemental
          ? !topVideo && (activeFrame===frameId || activeFrame===supplementalFrame)
          : !topVideo || supplementalVideo(topVideo);
        var mainCanReclaim = packet.frameId===frameId && activeFrame===supplementalFrame && !packet.supplemental;
        if (root && !explicit && (!passthrough || source===childWindow) &&
            (mainCanReclaim || (packet.frameId !== frameId && childCanLead))) {
          supplementalFrame = packet.supplemental ? packet.frameId : null;
          activeFrame = packet.frameId;
          window.__yiqikanInactiveFrame=activeFrame!==frameId;
          down({kind:'active',frameId:activeFrame});
        }
        if(root && pendingFullscreen && source && (!hosted || source===childWindow) && packet.frameId===activeFrame) {
          clearPendingFullscreen();
          if(!hosted)showIframe(source,'fullscreen');
        }
        if(source && source===childWindow && fullscreen)down({kind:'command',frameId:packet.frameId,method:'sync',value:{fullscreen:true}});
      }
      if (!root) { window.parent.postMessage(Object.assign({channel:'yiqikan-player',session:session},packet), '*'); return; }
      if(p.type==='PICTURE_IN_PICTURE' || p.type==='REQUEST_PICTURE_IN_PICTURE' || p.type==='BACKGROUND_PLAYBACK_PAUSED') {
        if(packet.frameId===activeFrame || (p.type==='REQUEST_PICTURE_IN_PICTURE' && !source && passthrough)) emitNative(packet);
        return;
      }
      var mediaMessage = ['SYNC_EVENT','MEDIA_REALTIME_STATUS','VIDEO_FOUND','REQUEST_RESYNC','PLAYER_CONTROL'].indexOf(p.type) >= 0;
      if (mediaMessage && packet.frameId !== activeFrame) return;
      if(mediaMessage && reportMedia(packet)===false && window.__isHost===true && biliPage(location)) {
        if(p.type==='SYNC_EVENT') return;
        if(p.type==='MEDIA_REALTIME_STATUS') p.payload=null;
      }
      if (p.type === 'FOUND_IFRAME' || p.type === 'PLAYER_CANDIDATE' || p.type === 'PLAYER_DRAG' || p.type === 'PLAYER_RESIZE' || p.type === 'PLAYER_FRAME_READY') return;
      emitNative(packet);
    }
  }
  window.addEventListener('message', function(event) {
    var p = event.data;
    if (!p || p.channel !== 'yiqikan-player' || p.session !== session || typeof p.kind !== 'string') return;
    if (event.source === window.parent && !root) {
      if (p.kind === 'layout') {
        parentScale=Math.max(.1,Math.min(10,Number(p.scale)||1));
        embeddedPresentation=p.presentation || null;
        if(surface) surface.style.setProperty('--yk-scale',String(1/uiScale()));
        refreshPictureInPictureControls();
        down(p); return;
      }
      if (p.kind === 'policy') {
        Object.keys(p.values).forEach(function(key) { window[key] = p.values[key]; });
        if (!window.__followSyncEnabled && window.__resetVideoSync) window.__resetVideoSync();
        refreshPictureInPictureControls();
        down(p); return;
      }
      if (p.kind === 'active') {
        activeFrame = p.frameId; explicit = true;
        window.__yiqikanInactiveFrame=activeFrame!==frameId;
        if(activeFrame!==frameId && window.__yiqikanSelectedVideo) window.__yiqikanSelectedVideo.pause();
        if (activeFrame !== frameId) { if (selected) restore(false); if (window.__resetVideoSync) window.__resetVideoSync(); }
        refreshPictureInPictureControls();
        down(p); return;
      }
      if (p.kind === 'command') {
        if (p.frameId === frameId) {
          attach();
          if (p.method === 'sync' && localSync) localSync(p.value);
          if (p.method === 'query' && localQuery) localQuery(p.value);
          if (p.method === 'restore') restore(p.value !== false);
          if (p.method === 'select') entries.forEach(function(entry,video) { if(entry.getAttribute('data-yk-entry')===String(p.value)) select(video); });
          if (p.method === 'present') present(p.value);
          if (p.method === 'pauseAll') pauseAll();
          if (p.method === 'reportPictureInPicture') reportPictureInPicture();
          if (p.method === 'pauseOutsidePictureInPicture') pauseOutsidePictureInPicture(p.value);
          if (p.method === 'wake') wake();
        } else down(p);
        return;
      }
    }
    if (!iframeFor(event.source)) return;
    if (typeof p.frameId !== 'string' || p.frameId.length > 100) return;
    if(p.kind!=='register' && !children.has(event.source)) children.set(event.source, p.frameId);
    receive(p, event.source);
  });
  // Give existing injection scripts the same transport in main and child frames.
  window.__yiqikanPost = send;
  function transport(value) { try { send(JSON.parse(value)); } catch (_) {} }
  transport.__ykTransport=true;
  window.ReactNativeWebView = {postMessage:transport};
  if (!root) up({kind:'register',frameId:frameId});

  function saveStyle(list, el, values) {
    Object.keys(values).forEach(function(key) {
      var prev = el.style.getPropertyValue(key), priority = el.style.getPropertyPriority(key);
      el.style.setProperty(key, values[key], 'important');
      list.push({el:el,key:key,prev:prev,priority:priority,value:el.style.getPropertyValue(key)});
    });
  }
  function undo(list) {
    for (var i = list.length - 1; i >= 0; i--) {
      var x = list[i];
      if(x.layout) {
        var layout=x.layout;
        if(layout.el.getAttribute('data-yk-layout')===layout.token) {
          if(layout.previous===null)layout.el.removeAttribute('data-yk-layout');
          else layout.el.setAttribute('data-yk-layout',layout.previous);
        }
        layout.node.remove();layouts.delete(layout.el);continue;
      }
      // Don't overwrite changes the website made after our transaction.
      if (x.el.style.getPropertyValue(x.key) !== x.value || x.el.style.getPropertyPriority(x.key) !== 'important') continue;
      if (x.prev) x.el.style.setProperty(x.key, x.prev, x.priority); else x.el.style.removeProperty(x.key);
    }
    list.length = 0;
  }
  function layoutParent(el) {
    return el.parentElement || el.getRootNode?.().host || null;
  }
  function unclip(el, list) {
    for (var parent = layoutParent(el); parent && parent !== el.ownerDocument.documentElement; parent = layoutParent(parent)) {
      var css = getComputedStyle(parent), values = {};
      if (css.transform !== 'none') values.transform = 'none';
      if (css.translate && css.translate !== 'none') values.translate = 'none';
      if (css.rotate && css.rotate !== 'none') values.rotate = 'none';
      if (css.scale && css.scale !== 'none') values.scale = 'none';
      if (css.filter !== 'none') values.filter = 'none';
      if (css.backdropFilter && css.backdropFilter !== 'none') values['backdrop-filter'] = 'none';
      if (css.webkitBackdropFilter && css.webkitBackdropFilter !== 'none') values['-webkit-backdrop-filter'] = 'none';
      if (css.perspective !== 'none') values.perspective = 'none';
      if (css.contain !== 'none') values.contain = 'none';
      if (css.containerType && css.containerType !== 'normal') values['container-type'] = 'normal';
      if (css.contentVisibility && css.contentVisibility !== 'visible') values['content-visibility'] = 'visible';
      if (css.willChange && /(?:transform|translate|rotate|scale|filter|backdrop-filter|perspective|contain)/i.test(css.willChange)) values['will-change'] = 'auto';
      if (css.overflow !== 'visible' || css.overflowX !== 'visible' || css.overflowY !== 'visible') values.overflow = 'visible';
      if (css.clipPath !== 'none') values['clip-path'] = 'none';
      values['z-index'] = '2147483645';
      saveStyle(list, parent, values);
    }
  }
  function viewport() {
    var v = window.visualViewport;
    return {x:v ? v.offsetLeft : 0,y:v ? v.offsetTop : 0,w:v ? v.width : window.innerWidth,h:v ? v.height : window.innerHeight,scale:v ? v.scale : 1};
  }
  function uiScale() { return root ? viewport().scale : parentScale; }
  function fullBox() {
    var v=viewport();
    // WKWebView can keep the portrait visualViewport width after the native
    // view rotates. At 1x the layout viewport is the current fullscreen size.
    return {x:v.x,y:v.y,w:Math.abs(v.scale-1)<.01?window.innerWidth:v.w,h:Math.abs(v.scale-1)<.01?window.innerHeight:v.h};
  }
  function constrain(b) {
    var v = viewport(), pad = 8 / v.scale;
    var ratio=b.ratio || b.w/b.h || 16/9;
    var maxW = Math.min(Math.max(80, v.w - pad * 2), Math.max(80, v.h - pad * 2) * ratio);
    var minW = Math.min(180 / v.scale, maxW);
    b.w = Math.max(minW, Math.min(b.w, maxW));
    b.h = b.w/ratio; b.ratio=ratio;
    b.x = Math.max(v.x + pad, Math.min(b.x, v.x + v.w - b.w - pad));
    b.y = Math.max(v.y + pad, Math.min(b.y, v.y + v.h - b.h - pad));
    return b;
  }
  function defaultBox(ratio) {
    ratio=Number(ratio)>0?Number(ratio):16/9;
    var v = viewport(), w = Math.min(300 / v.scale, v.w * .75, v.h*.7*ratio);
    return constrain({x:v.x + v.w - w - 10 / v.scale,y:v.y + 12 / v.scale,w:w,h:w/ratio,ratio:ratio});
  }
  function settleBox(b) {
    constrain(b);
    var v=viewport(),pad=8/v.scale,min=v.x+pad,max=v.x+v.w-b.w-pad;
    // Keep a useful free-placement region even when the window nearly fills
    // the viewport, with the same snap distance at different page zoom levels.
    var near=Math.min(16/v.scale,Math.max(0,max-min)/4);
    if(b.x-min<=near)b.x=min;
    else if(max-b.x<=near)b.x=max;
    return b;
  }
  function bindPlayerGesture(handle,owner,move,complete,blocked,start) {
    var gesture=null;
    function finish(event) {
      var g=gesture;
      if(!g || (event && event.pointerId!==g.id))return;
      gesture=null;
      if(handle.hasPointerCapture(g.id))handle.releasePointerCapture(g.id);
      if(g.moved && event && event.type==='pointerup' && complete)complete();
      wake();
    }
    handle.addEventListener('pointerdown',function(event) {
      if(event.button!==0 || event.isPrimary===false || gesture || (blocked && blocked()))return;
      event.stopPropagation();
      if(start)start();
      gesture={id:event.pointerId,x:event.screenX,y:event.screenY,startX:event.screenX,startY:event.screenY,moved:false};
      handle.setPointerCapture(event.pointerId);wake();clearTimeout(idle);
    });
    handle.addEventListener('pointermove',function(event) {
      var g=gesture;
      if(!g || event.pointerId!==g.id)return;
      if(event.pointerType==='mouse' && !(event.buttons&1)) {finish();return;}
      if(!g.moved && Math.hypot(event.screenX-g.startX,event.screenY-g.startY)<=4)return;
      g.moved=true;owner.__suppressPlayerClick=true;
      // screen coordinates stay stable while the iframe itself moves. Both
      // top-document and child gestures use the same zoom-independent units.
      move(event.screenX-g.x,event.screenY-g.y);
      g.x=event.screenX;g.y=event.screenY;
      event.preventDefault();event.stopPropagation();
    });
    handle.addEventListener('pointerup',finish);
    handle.addEventListener('pointercancel',finish);
    handle.addEventListener('lostpointercapture',finish);
    return {cancel:function(){finish();}};
  }
  function rectStyles(b) {
    return {position:'fixed',left:b.x+'px',top:b.y+'px',width:b.w+'px',height:b.h+'px','max-width':'none','max-height':'none','box-sizing':'border-box',border:'0',margin:'0','z-index':'2147483646','object-fit':'contain',background:'#000',visibility:'visible',opacity:'1',transform:'none','border-radius':12/uiScale()+'px',display:'block'};
  }
  function saveLayout(list,el,b,squareCorners) {
    // Player libraries may clear video/iframe inline dimensions on a delayed
    // resize. Keep the same geometry in our own rule, without observing and
    // repeatedly rewriting the website's styles. Inline styles still cover
    // existing !important declarations and pages that disallow inline sheets.
    var doc=el.ownerDocument,token=frameId+'-'+(++layoutSequence),node=doc.createElement('style');
    node.setAttribute('data-yk-layout-style',token);
    node.textContent='[data-yk-layout="'+token+'"]{}';
    var tree=el.getRootNode?.();
    (tree && tree.host ? tree : doc.head || doc.documentElement).appendChild(node);
    var rule=node.sheet && node.sheet.cssRules[0];
    if(rule) {
      var layout={el:el,node:node,style:rule.style,token:token,previous:el.getAttribute('data-yk-layout')};
      layouts.set(el,layout);list.push({layout:layout});el.setAttribute('data-yk-layout',token);
    } else node.remove();
    saveStyle(list,el,rectStyles(b));applyBox(el,b,list,squareCorners);
  }
  function syncAncestorZIndex(el, list, full) {
    var targetZ = full ? '2147483647' : '2147483645';
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      if (x.layout || x.el === el || x.key !== 'z-index') continue;
      var current = x.el.style.getPropertyValue('z-index'), priority = x.el.style.getPropertyPriority('z-index');
      if (current !== x.value || priority !== 'important') { x.prev = current; x.priority = priority; }
      if (current !== targetZ || priority !== 'important') x.el.style.setProperty('z-index', targetZ, 'important');
      x.value = x.el.style.getPropertyValue('z-index');
    }
  }
  var fullscreenGuards = new Map();
  var FULLSCREEN_GUARD_CSS =
    'html[data-yk-fullscreen][data-yk-fullscreen]::before,html[data-yk-fullscreen][data-yk-fullscreen]::after,' +
    'html[data-yk-fullscreen][data-yk-fullscreen] body::before,html[data-yk-fullscreen][data-yk-fullscreen] body::after{' +
      'display:none!important;content:none!important;visibility:hidden!important;opacity:0!important;pointer-events:none!important;' +
    '}' +
    'html[data-yk-fullscreen][data-yk-fullscreen] body > :not([data-yk-fs-keep]){' +
      'visibility:hidden!important;opacity:0!important;pointer-events:none!important;' +
    '}' +
    'html[data-yk-fullscreen][data-yk-fullscreen] [data-yk-fs-keep="ancestor"]{' +
      'transform:none!important;translate:none!important;rotate:none!important;scale:none!important;' +
      'filter:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;' +
      'perspective:none!important;contain:none!important;container-type:normal!important;' +
      'content-visibility:visible!important;will-change:auto!important;' +
      'overflow:visible!important;clip-path:none!important;' +
    '}';
  function clearFullscreenGuard(doc) {
    var guard = fullscreenGuards.get(doc);
    if (!guard) return;
    fullscreenGuards.delete(doc);
    try {
      if (doc.documentElement) doc.documentElement.removeAttribute('data-yk-fullscreen');
      guard.nodes.forEach(function(node) { node.removeAttribute('data-yk-fs-keep'); });
      if (guard.style) guard.style.remove();
    } catch (_) {}
  }
  function syncFullscreenGuard() {
    var active = new Map();
    if (hosted && fullscreen && hosted.isConnected) active.set(hosted.ownerDocument, hosted);
    if (selected && fullscreen && selected.isConnected) active.set(selected.ownerDocument, selected);
    if (theaterVideo && theaterVideo.isConnected) {
      active.set(theaterVideo.ownerDocument, theaterVideo);
      if (root && theaterVideo.ownerDocument !== document) {
        var child = theaterVideo.ownerDocument.defaultView;
        try {
          while (child && child !== window) {
            var frame = child.frameElement;
            if (!frame || !frame.isConnected) break;
            if (!active.has(frame.ownerDocument)) active.set(frame.ownerDocument, frame);
            child = child.parent;
          }
        } catch (_) {}
      }
    }
    Array.from(fullscreenGuards.keys()).forEach(function(doc) {
      if (!active.has(doc)) clearFullscreenGuard(doc);
    });
    if (active.has(document)) installCss();
    active.forEach(function(target, doc) {
      var existing = fullscreenGuards.get(doc);
      if (existing && existing.target === target && doc.documentElement && doc.documentElement.hasAttribute('data-yk-fullscreen')) return;
      clearFullscreenGuard(doc);
      if (!doc.documentElement) return;
      var nodes = [];
      for (var cur = target; cur && cur !== doc.body && cur !== doc.documentElement; cur = layoutParent(cur)) {
        cur.setAttribute('data-yk-fs-keep', cur === target ? 'target' : 'ancestor');
        nodes.push(cur);
      }
      var style = null;
      if (doc !== document) {
        style = doc.createElement('style');
        style.setAttribute('data-yk-fullscreen-guard', '');
        style.textContent = FULLSCREEN_GUARD_CSS;
        (doc.head || doc.documentElement).appendChild(style);
      }
      doc.documentElement.setAttribute('data-yk-fullscreen', '');
      fullscreenGuards.set(doc, { target: target, nodes: nodes, style: style });
    });
  }
  function applyBox(el, b, owned = changed.concat(hostedChanges), squareCorners = fullscreen) {
    var values = rectStyles(b);
    if(squareCorners) { values['border-radius']='0'; values['z-index']='2147483647'; }
    var layout=layouts.get(el);
    // If the site changed its inline styles since our last write, restore those
    // latest values when closing, even after a subsequent drag or full screen.
    owned.forEach(function(x) {
      if(x.el!==el || !keyIn(values,x.key))return;
      var current=el.style.getPropertyValue(x.key),priority=el.style.getPropertyPriority(x.key);
      if(current!==x.value || priority!=='important') {x.prev=current;x.priority=priority;}
    });
    Object.keys(values).forEach(function(key) {
      if(layout)layout.style.setProperty(key,values[key],'important');
      el.style.setProperty(key,values[key],'important');
    });
    // Update transaction's owned values for conditional restoration after dragging.
    owned.forEach(function(x) { if (x.el === el && keyIn(values,x.key)) x.value = el.style.getPropertyValue(x.key); });
  }
  function fitTheaterElement(el, bounds, firstLayout) {
    if(firstLayout) {
      unclip(el,theaterChanges);
      saveLayout(theaterChanges,el,bounds,true);
    } else applyBox(el,bounds,theaterChanges,true);
    syncAncestorZIndex(el,theaterChanges,true);
    syncFullscreenGuard();
  }
  function keyIn(values,key) { return Object.prototype.hasOwnProperty.call(values,key); }
  function removeFrameChrome() { if(frameChrome) frameChrome.remove(); frameChrome=null; }
  function releaseIframe(notify) {clearPendingFullscreen();restoreHosted();if(notify!==false)emitNative({frameId:activeFrame,payload:{type:'PLAYER_RELEASED'}});scan();}
  function positionFrameChrome(b) {
    if(!frameChrome)return;
    applyBox(frameChrome,b);
    frameChrome.style.setProperty('background','transparent','important');
    frameChrome.style.setProperty('z-index','2147483647','important');
    frameChrome.style.setProperty('display',fullscreen?'none':'block','important');
  }
  function restoreHosted() {
    if(childWindow) childWindow.postMessage({channel:'yiqikan-player',session:session,kind:'layout',scale:uiScale()},'*');
    var wasHosted=Boolean(hosted); removeFrameChrome(); passthrough=false; undo(hostedChanges); if(hostedPlaceholder) hostedPlaceholder.remove(); hostedPlaceholder = null; hosted = null; childWindow = null; if(wasHosted) fullscreen=false;
    syncFullscreenGuard();
  }
  function expireFrame() {
    var wasPresented=Boolean(hosted);
    var previousMode=fullscreen?'fullscreen':hosted?'floating':'page';
    clearPendingFullscreen();
    restoreHosted(); activeFrame=frameId; explicit=false; window.__yiqikanInactiveFrame=false;
    if(window.__resetVideoSync) window.__resetVideoSync();
    down({kind:'active',frameId:frameId});
    if(wasPresented) send({type:'PLAYER_EXPIRED',previousMode:previousMode,message:'视频页面已切换'});
  }
  function showIframe(source, next) {
    var iframe = iframeFor(source);
    if (!iframe) return;
    if (next === 'inline' || next === 'released') { restoreHosted(); return; }
    if (hosted !== iframe) {
      restoreHosted(); hosted = iframe; childWindow = source;
      var r=iframe.getBoundingClientRect(); hostedPlaceholder=document.createElement('div');
      hostedPlaceholder.setAttribute('data-yk-frame-placeholder','');
      hostedPlaceholder.style.cssText='height:'+r.height+'px;display:flex;align-items:center;justify-content:center;background:#17191f;color:white;';
      hostedPlaceholder.appendChild(button('视频在小窗播放 · 收回',function() { down({kind:'command',frameId:activeFrame,method:'restore'}); }));
      iframe.parentNode.insertBefore(hostedPlaceholder,iframe);
      unclip(iframe,hostedChanges); saveLayout(hostedChanges,iframe,defaultBox(16/9));
    }
    if (root) {
      if (next === 'fullscreen') { fullscreen = true; applyBox(iframe,fullBox(),hostedChanges,true); }
      else { fullscreen = false; if(!box) box=defaultBox(16/9); applyBox(iframe,constrain(Object.assign({},box)),hostedChanges,false); }
      syncAncestorZIndex(iframe,hostedChanges,fullscreen);
    } else {
      var childFull = next === 'fullscreen';
      applyBox(iframe,fullBox(),hostedChanges,childFull);
      syncAncestorZIndex(iframe,hostedChanges,childFull);
    }
    syncFullscreenGuard();
    source.postMessage({channel:'yiqikan-player',session:session,kind:'layout',scale:uiScale(),presentation:next},'*');
    if(frameChrome) { positionFrameChrome(fullscreen?fullBox():constrain(Object.assign({},box))); frameChrome.hidden=fullscreen; }
  }
  function moveHosted(dx,dy,end) {
    if (!hosted || !root || fullscreen) return;
    var v = viewport(); box = constrain(box || defaultBox(16/9));
    box.x += Number(dx || 0) / v.scale; box.y += Number(dy || 0) / v.scale;
    if (end) settleBox(box);
    constrain(box); applyBox(hosted,box); positionFrameChrome(box);
  }
  function resizedBox(b,dx,dy,factor) {
    var v=viewport(), ratio=b.ratio||b.w/b.h, width=b.w;
    if(factor) width*=Math.max(.5,Math.min(2,Number(factor)||1));
    else width+=Math.abs(dx)>=Math.abs(dy*ratio)?dx:dy*ratio;
    width=Math.max(Math.min(180/v.scale,v.w-16/v.scale),width);
    var next={x:b.x,y:b.y,w:width,h:width/ratio,ratio:ratio};
    if(factor) { next.x+=(b.w-width)/2; next.y+=(b.h-next.h)/2; }
    return constrain(next);
  }
  function resizeHosted(p) {
    if(!hosted || !root || fullscreen) return;
    var scale=viewport().scale;
    box=resizedBox(box||defaultBox(16/9),Number(p.dx||0)/scale,Number(p.dy||0)/scale,p.factor);
    applyBox(hosted,box);
    positionFrameChrome(box);
  }
  function restore(notify, forget) {
    clearPendingFullscreen();
    clearTimeout(idle);
    if (surface) surface.remove(); if (cover) cover.remove();
    if (selected) { selected.controls = controlsBefore; selected.removeEventListener('click',wake); }
    selectedListeners.forEach(function(x) { x.video.removeEventListener(x.event,x.callback); }); selectedListeners=[];
    undo(changed); surface = cover = null;
    window.__yiqikanSelectedVideo = forget ? null : selected || window.__yiqikanSelectedVideo;
    if(forget) selectedBiliPage='';
    selected = null; mode = 'inline'; fullscreen = false;
    syncFullscreenGuard();
    if (notify) send({type:'PLAYER_RELEASED',mode:'inline'});
    scan();
  }
  function framePresentation(next) { send({type:'PLAYER_PRESENTATION',mode:next}); }
  function resizeSelected(next) {
    if (!selected) return;
    mode = next; fullscreen = next === 'fullscreen';
    var v = viewport(), b = !root || fullscreen ? fullBox() : constrain(Object.assign({},box || defaultBox(selected.videoWidth / selected.videoHeight || 16/9)));
    applyBox(selected,b,changed,fullscreen); syncAncestorZIndex(selected,changed,fullscreen); applyBox(surface,b);
    surface.style.setProperty('background','transparent','important'); surface.style.setProperty('pointer-events','auto','important');
    surface.style.setProperty('z-index','2147483647','important');
    surface.style.setProperty('--yk-scale',String(1/uiScale()));
    surface.querySelector('[data-yk-controls]').style.display = fullscreen ? 'none' : 'flex';
    if(fullscreen) surface.querySelector('[data-yk-rates]').hidden=true;
    syncFullscreenGuard();
    if (!root) framePresentation(next);
  }
  function button(label, action) {
    var b = document.createElement('button'); b.type='button'; b.textContent=label;
    b.setAttribute('aria-label',label); b.addEventListener('click',function(e) { e.stopPropagation(); action(e); wake(); });
    return b;
  }
  var icons={
    // Two overlapping screens from the app icon, with a larger play cutout at badge size.
    entryPlay:'<path fill="currentColor" fill-opacity=".5" stroke="none" d="M6 5.8A3 3 0 0 1 9 3h11a3.5 3.5 0 0 1 3.5 3.5v6A3.5 3.5 0 0 1 20 16h-.3v-5.5A4.7 4.7 0 0 0 15 5.8Z"/><path fill="currentColor" fill-rule="evenodd" stroke="none" d="M4 7h11a3.5 3.5 0 0 1 3.5 3.5v7A3.5 3.5 0 0 1 15 21H4a3.5 3.5 0 0 1-3.5-3.5v-7A3.5 3.5 0 0 1 4 7Zm3.4 3.9v6.2c0 .55.61.88 1.08.6l5.12-3.1a.7.7 0 0 0 0-1.2l-5.12-3.1a.71.71 0 0 0-1.08.6Z"/>',
    play:'<path d="m9 5 11 7-11 7Z" fill="currentColor" stroke="none"/>',
    pause:'<path d="M8 5v14M16 5v14" stroke-width="3.5"/>',
    fullscreen:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
    pip:'<rect x="3" y="4" width="18" height="16" rx="2" fill="none"/><rect x="11.5" y="11.5" width="6.5" height="5.5" rx="1.2" fill="currentColor" stroke="none"/>',
    close:'<path d="m6 6 12 12M18 6 6 18"/>',
    resize:'<path d="m9 19 10-10m-4 10 4-4"/>',
    grip:'<path d="M8 9h8M8 15h8"/>',
    settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2.5" fill="#12151b"/><circle cx="15" cy="17" r="2.5" fill="#12151b"/>'
  };
  function icon(name) { return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>'; }
  function iconButton(label,name,action) { var b=button(label,action); b.innerHTML=icon(name); b.title=label; return b; }
  function pictureInPictureVideo() {
    if(window.__yiqikanInactiveFrame || !(selected || theaterVideo || embeddedPresentation)) return null;
    return selected || theaterVideo || window.__yiqikanCurrentVideo?.();
  }
  function supportsWebPictureInPicture(video) {
    return Boolean(video?.ownerDocument===document && video.readyState>=2 && !video.ended && !video.error && video.webkitSupportsPresentationMode?.(pictureInPictureMode));
  }
  function requestWebPictureInPicture(event) {
    if(!event.isTrusted || !window.__yiqikanAllowPictureInPicture) return;
    var video=pictureInPictureVideo();
    if(!supportsWebPictureInPicture(video)) {
      send({type:'TOAST',message:video && video.readyState<2 && !video.error?'视频还在加载，稍后再试':'当前视频不能打开系统小窗'});
      return;
    }
    if(video.webkitPresentationMode===pictureInPictureMode) return;
    pipVideo=video;
    clearTimeout(pipRequestTimer);
    var reportFailure=function() {
      if(pipVideo!==video || video.webkitPresentationMode===pictureInPictureMode) return;
      pipVideo=null;
      if(!document.hidden) send({type:'TOAST',message:video.paused?'当前视频暂停时无法打开系统小窗，可播放后再试':'系统未能打开小窗'});
    };
    send({type:'REQUEST_PICTURE_IN_PICTURE'});
    try { video.webkitSetPresentationMode(pictureInPictureMode); } catch (_) { reportFailure(); return; }
    if(video.webkitPresentationMode!==pictureInPictureMode) pipRequestTimer=setTimeout(reportFailure,${IOS_PIP_ENTRY_TIMEOUT_MS});
  }
  function refreshPictureInPictureControls() {
    var platform=window.__yiqikanPictureInPicturePlatform;
    if(!platform) return;
    var video=pictureInPictureVideo();
    var allowed=Boolean(window.__yiqikanAllowPictureInPicture);
    var iosReady=platform==='ios' && allowed && supportsWebPictureInPicture(video) && video.webkitPresentationMode!==pictureInPictureMode;
    var full=fullscreen || theaterVideo || embeddedPresentation==='fullscreen';
    var inlineButton=surface && surface.querySelector('[data-yk-system-pip]');
    if(inlineButton) inlineButton.hidden=!(platform==='android' ? allowed : iosReady && !full);
    var frameButton=frameChrome && frameChrome.querySelector('[data-yk-system-pip]');
    if(frameButton) frameButton.hidden=!(platform==='android' && allowed);
    if(platform!=='ios') return;
    var available=full
      ? allowed && window.__yiqikanFullscreenPipAvailable && video?.ownerDocument===document && video.webkitPresentationMode!==pictureInPictureMode
      : iosReady && !surface && embeddedPresentation==='float';
    if(available && !systemPipButton) {
      systemPipButton=iconButton('系统小窗','pip',requestWebPictureInPicture);
      document.documentElement.appendChild(systemPipButton);
    }
    if(systemPipButton) {
      systemPipButton.hidden=!available;
      var controlsHidden=Boolean(full && !window.__yiqikanShowFullscreenPip);
      systemPipButton.disabled=controlsHidden;
      systemPipButton.setAttribute('aria-hidden',String(!available || controlsHidden));
      systemPipButton.setAttribute('data-yk-pip-overlay',full?'fullscreen':'floating');
      var scale=uiScale();
      systemPipButton.style.setProperty('--yk-scale',String(1/scale));
      if(full && available) {
        var bounds=fullBox();
        var rightInset=window.__yiqikanFullscreenPipRightInset ?? ${FULLSCREEN_PIP_RIGHT_INSET};
        systemPipButton.style.setProperty('left',(bounds.x+bounds.w-(rightInset+${FULLSCREEN_ACTION_BUTTON_SIZE})/scale)+'px','important');
        systemPipButton.style.setProperty('top',(bounds.y+${(FULLSCREEN_HEADER_HEIGHT - FULLSCREEN_ACTION_BUTTON_SIZE) / 2}/scale)+'px','important');
      } else {
        systemPipButton.style.removeProperty('left');
        systemPipButton.style.removeProperty('top');
      }
    }
  }
  function reportPictureInPicture() {
    if(window.__yiqikanPictureInPicturePlatform!=='ios') return;
    if(root && activeFrame!==frameId) {
      down({kind:'command',frameId:activeFrame,method:'reportPictureInPicture'});
      return;
    }
    var video=pictureInPictureVideo() || pipVideo;
    if(video?.webkitPresentationMode!==pictureInPictureMode) return;
    clearTimeout(pipRequestTimer);
    pipVideo=video;
    send({type:'PICTURE_IN_PICTURE',active:true});
    refreshPictureInPictureControls();
  }
  function pauseOutsidePictureInPicture(id) {
    if(window.__yiqikanPictureInPicturePlatform!=='ios') return;
    if(root && activeFrame!==frameId) {
      down({kind:'command',frameId:activeFrame,method:'pauseOutsidePictureInPicture',value:id});
      return;
    }
    var video=pictureInPictureVideo();
    if(!video) return;
    if(video.webkitPresentationMode===pictureInPictureMode) {
      reportPictureInPicture();
      return;
    }
    if(!document.hidden) return;
    video.pause();
    if(video.paused) send({type:'BACKGROUND_PLAYBACK_PAUSED',id:id,currentTime:video.currentTime});
  }
  document.addEventListener('webkitpresentationmodechanged',function(event) {
    if(window.__yiqikanPictureInPicturePlatform!=='ios') return;
    var video=event.target;
    var active=video.webkitPresentationMode===pictureInPictureMode;
    if(active ? video!==pictureInPictureVideo() && video!==pipVideo : video!==pipVideo) return;
    clearTimeout(pipRequestTimer);
    pipVideo=active?video:null;
    send({type:'PICTURE_IN_PICTURE',active:active});
    refreshPictureInPictureControls();
  },true);
  function playerPictureInPictureButton() {
    var control=iconButton('系统小窗','pip',function(event) {
      if(window.__yiqikanPictureInPicturePlatform==='android') {
        if(event.isTrusted) send({type:'REQUEST_PICTURE_IN_PICTURE'});
      } else requestWebPictureInPicture(event);
    });
    control.hidden=true;control.setAttribute('data-yk-system-pip','');
    return control;
  }
  var entryLabel='异起看播放';
  function entryButton(action) {
    var b=button(entryLabel,action); b.setAttribute('data-yk-entry',String(++sequence)); b.hidden=true;
    b.innerHTML=icon('entryPlay')+'<span>'+entryLabel+'</span>';
    b.addEventListener('click',function() { pendingEntryAttention=null; },true);
    b.addEventListener('animationend',function(e) {
      if(e.animationName==='yk-entry-attention') b.removeAttribute('data-yk-entry-attention');
    });
    // Use the same pointer gesture on WKWebView and Android WebView. Keep a
    // normal tap in its trusted click so iOS can start playback immediately.
    b.addEventListener('pointerdown',function(e) {
      if(!e.isPrimary || e.button!==0 || b.disabled || !b.__entryLayout) return;
      pendingEntryAttention=null;
      b.removeAttribute('data-yk-entry-attention');
      b.__suppressEntryClick=false;
      var r=b.getBoundingClientRect();
      b.__entryDrag={id:e.pointerId,x:e.clientX,y:e.clientY,left:r.left,top:r.top,moved:false};
      b.setPointerCapture(e.pointerId);
    });
    b.addEventListener('pointermove',function(e) {
      var d=b.__entryDrag, layout=b.__entryLayout;
      if(!d || d.id!==e.pointerId || !layout) return;
      var dx=e.clientX-d.x,dy=e.clientY-d.y;
      if(!d.moved && Math.hypot(dx,dy)*layout.scale<6) return;
      d.moved=true; b.__suppressEntryClick=true; b.setAttribute('data-yk-entry-dragging','');
      var r=layout.rect,vp=layout.viewport;
      var x=Math.max(vp.x+layout.pad,Math.min(d.left+dx,vp.x+vp.w-layout.w-layout.pad));
      var y=Math.max(vp.y+layout.pad,Math.min(d.top+dy,vp.y+vp.h-layout.h-layout.pad));
      // Stay near this video's perimeter even if a finger travels far away.
      x=Math.max(r.left-layout.w-layout.gap,Math.min(x,r.right+layout.gap));
      y=Math.max(r.top-layout.h-layout.gap,Math.min(y,r.bottom+layout.gap));
      setEntryPosition(b,{x:x,y:y}); e.preventDefault();
    });
    function finish(e) {
      var d=b.__entryDrag;
      if(!d || d.id!==e.pointerId) return;
      b.__entryDrag=null; b.removeAttribute('data-yk-entry-dragging');
      if(d.moved && b.__entryLayout) {
        var r=b.getBoundingClientRect(),best=null,distance=Infinity;
        b.__entryLayout.edges.forEach(function(edge) {
          var x=Math.max(edge.x1,Math.min(r.left,edge.x2)),y=Math.max(edge.y1,Math.min(r.top,edge.y2));
          var delta=Math.hypot(x-r.left,y-r.top);
          if(delta<distance) { distance=delta;best={edge:edge.name,t:edge.x2>edge.x1?(x-edge.x1)/(edge.x2-edge.x1):edge.y2>edge.y1?(y-edge.y1)/(edge.y2-edge.y1):0}; }
        });
        if(best) b.__entryAnchor=best;
      }
      if(e.type!=='pointerup') b.__suppressEntryClick=true;
      if(b.hasPointerCapture(e.pointerId)) b.releasePointerCapture(e.pointerId);
      scan();
    }
    b.addEventListener('pointerup',finish); b.addEventListener('pointercancel',finish); b.addEventListener('lostpointercapture',finish);
    return b;
  }
  function isValidPlayerIframe(f) {
    if (!f || f.tagName !== 'IFRAME') return false;
    var id = (f.id || '').toLowerCase();
    if (id === 'buffer' || id === 'install') return false;
    var r = f.getBoundingClientRect(), src = (f.getAttribute('src') || '').trim();
    if (!src || src === 'about:blank' || /\/(?:prestrain|buffer)\.html(?:[?#]|$)/i.test(src)) return false;
    return r.width >= 100 && r.height >= 100 && getComputedStyle(f).visibility !== 'hidden';
  }
  function playerIframes() {
    // Require an explicit website player container (or an active site rule's
    // playerContainer). Generic ads, MacCMS loading buffers, and hidden frames
    // must never become a playback candidate.
    var list = [];
    try {
      var ruled = window.__yiqikanSiteRules && window.__yiqikanSiteRules.playerContainer && window.__yiqikanSiteRules.playerContainer(null);
      if (ruled && ruled.status === 'applied' && ruled.value) {
        var ruledEl = ruled.value;
        if (ruledEl.tagName === 'IFRAME' && isValidPlayerIframe(ruledEl)) list.push(ruledEl);
        else if (ruledEl.querySelectorAll) {
          Array.from(ruledEl.querySelectorAll('iframe')).forEach(function(f) {
            if (isValidPlayerIframe(f) && list.indexOf(f) < 0) list.push(f);
          });
        }
      }
    } catch (_) {}
    Array.from(document.querySelectorAll('#playleft iframe,.MacPlayer iframe,.player-container iframe,#player iframe,.embed-responsive iframe')).forEach(function(f) {
      if (isValidPlayerIframe(f) && list.indexOf(f) < 0) list.push(f);
    });
    return list;
  }
  var libvioFailure = null, libvioRetriedDocument = null, libvioFailureReported = false, libvioTapPlayedDocument = null;
  function recoverLibvioPlayer() {
    if (!root || window.__isHost !== false || window.__canNavigate !== false || document.hidden ||
        location.origin !== 'https://libvio.host' || !/^\/(?:w|play|vodplay)\/\d+-\d+-\d+\.html$/.test(location.pathname)) {
      libvioFailure = null;
      return;
    }
    var frames = playerIframes().filter(function(frame) {
      var doc = frame.contentDocument;
      return doc && doc.location.origin === location.origin && doc.location.pathname === '/vid/plyr/vr2.php';
    });
    var frame = frames.length === 1 ? frames[0] : null;
    var playerDocument = frame && frame.contentDocument;
    if (playerDocument && playerDocument.readyState === 'complete' && playerDocument !== libvioTapPlayedDocument
        && !playerDocument.querySelector('video')) {
      var tapPlay = playerDocument.getElementById('tap-play');
      if (tapPlay && frame.contentWindow.getComputedStyle(tapPlay).display !== 'none') {
        var tapRect = tapPlay.getBoundingClientRect();
        if (tapRect.width > 0 && tapRect.height > 0) {
          libvioTapPlayedDocument = playerDocument;
          try { tapPlay.click(); return; } catch (_) {}
        }
      }
    }
    var retry = playerDocument && playerDocument.querySelector('#error-overlay #err-retry');
    var hit = null;
    if (retry && playerDocument.readyState === 'complete' &&
        !Array.from(playerDocument.querySelectorAll('video')).some(function(video) { return video.readyState >= 2 && !video.error; })) {
      var rect = retry.getBoundingClientRect();
      if (rect.width && rect.height) hit = playerDocument.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2);
    }
    if (!hit || !retry.contains(hit) || playerDocument === libvioRetriedDocument || libvioFailureReported ||
        frame.contentWindow.getComputedStyle(retry.closest('#error-overlay')).opacity === '0') {
      libvioFailure = null;
      return;
    }
    var now = Date.now();
    if (!libvioFailure || libvioFailure.document !== playerDocument) {
      libvioFailure = { document: playerDocument, since: now };
      return;
    }
    if (now - libvioFailure.since < 1000) return;
    // The site's red button can be visible before its handler exists. A
    // same-origin iframe reload also reloads the missing script/style.
    if (!libvioRetriedDocument) {
      libvioRetriedDocument = playerDocument;
      try { frame.contentWindow.location.reload(); return; } catch (_) {}
    }
    libvioFailureReported = true;
    send({type:'LIBVIO_PLAYER_UNAVAILABLE',pageUrl:location.href});
  }
  function openIframe(f) {
    if(!f.isConnected) return;
    box=defaultBox(f.getBoundingClientRect().width/f.getBoundingClientRect().height||16/9);
    showIframe(f.contentWindow,'float'); passthrough=true;
    activeFrame=children.get(f.contentWindow)||frameId; explicit=activeFrame!==frameId;
    window.__yiqikanInactiveFrame=activeFrame!==frameId; down({kind:'active',frameId:activeFrame});
    frameChrome=document.createElement('div');frameChrome.setAttribute('data-yk-frame-player','');
    frameChrome.innerHTML='<div data-yk-top><div data-yk-drag role="button" aria-label="拖动播放器"></div></div><div data-yk-frame-bottom></div>';
    frameChrome.querySelector('[data-yk-drag]').innerHTML=icon('grip');
    frameChrome.querySelector('[data-yk-top]').appendChild(iconButton('关闭异起看小窗','close',releaseIframe));
    var actions=frameChrome.querySelector('[data-yk-frame-bottom]');
    if(window.__yiqikanPictureInPicturePlatform==='android') actions.appendChild(playerPictureInPictureButton());
    actions.appendChild(iconButton('异起看全屏','fullscreen',function(){send({type:'REQUEST_FULLSCREEN'});}));
    frameChrome.addEventListener('pointerdown',function(e){e.currentTarget.__suppressPlayerClick=false;},true);
    bindPlayerGesture(frameChrome.querySelector('[data-yk-drag]'),frameChrome,
      function(dx,dy){moveHosted(dx,dy,false);},function(){moveHosted(0,0,true);});
    document.documentElement.appendChild(frameChrome);positionFrameChrome(box);frameChrome.style.setProperty('--yk-scale',String(1/uiScale()));
    emitNative({frameId:frameId,payload:{type:'PLAYER_IFRAME_SELECTED',title:document.title}});scan();
  }
  function hideEntry(b) {
    if(!b.hidden)b.hidden=true;
    b.removeAttribute('data-yk-entry-attention');
  }
  // A usable entry can precede the first playable frame by several seconds.
  // Key the follow-up to the same video/iframe even if the bridge replaces its button.
  function hintEntry(b,target,playable) {
    if(entryAttentionShown && (!pendingEntryAttention || !playable || !pendingEntryAttention.has(target))) return;
    if(document.hidden || !document.getElementById('yiqikan-player-css')) return;
    var followUp=entryAttentionShown;
    entryAttentionShown=true;
    var since=pendingEntryAttention?.get(target);
    pendingEntryAttention=null;
    if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if(followUp && performance.now()-since<4000) return;
    if(!playable) {
      pendingEntryAttention=new WeakMap();
      pendingEntryAttention.set(target,performance.now());
    }
    b.setAttribute('data-yk-entry-attention',followUp?'playable':'initial');
  }
  function placeEntry(b,r,visible,ready,target,playable) {
    // Fullscreen/floating playback hides these entries. Avoid both geometry
    // work and repeated DOM mutations until an entry can be shown again.
    if(!visible) { hideEntry(b); return; }
    var vp=viewport(), scale=uiScale(), h=44/scale, pad=8/scale,gap=2/scale;
    // Give full-width players more breathing room. Keep the compact footprint
    // for small videos and layouts with space to dock beside the picture.
    var w=(r.width*scale>=200 && (vp.w-r.width)*scale<96 ? 104 : 96)/scale;
    if(!b.__entryLayout || b.__entryLayout.w!==w) b.style.setProperty('width',w+'px','important');
    var minX=vp.x+pad,maxX=vp.x+vp.w-w-pad,minY=vp.y+pad,maxY=vp.y+vp.h-h-pad,edges=[];
    var x1=Math.max(minX,Math.min(r.left,r.right-w)),x2=Math.min(maxX,Math.max(r.left,r.right-w));
    var y1=Math.max(minY,Math.min(r.top,r.bottom-h)),y2=Math.min(maxY,Math.max(r.top,r.bottom-h));
    function edge(name,x1,y1,x2,y2) { if(x1<=x2 && y1<=y2 && x1>=minX && x2<=maxX && y1>=minY && y2<=maxY) edges.push({name:name,x1:x1,y1:y1,x2:x2,y2:y2}); }
    edge('bottom',x1,r.bottom+gap,x2,r.bottom+gap);
    edge('top',x1,r.top-h-gap,x2,r.top-h-gap);
    edge('left',r.left-w-gap,y1,r.left-w-gap,y2);
    edge('right',r.right+gap,y1,r.right+gap,y2);
    b.__entryLayout={rect:r,viewport:vp,scale:scale,w:w,h:h,pad:pad,gap:gap,edges:edges};
    b.hidden=!visible || !edges.length || r.bottom<vp.y || r.top>vp.y+vp.h || r.right<vp.x || r.left>vp.x+vp.w;
    b.disabled=!ready; b.setAttribute('aria-label',ready?entryLabel:'先在网页播放'); b.title=ready?'使用异起看播放器，可切换全屏':'请先在网页启动视频';
    b.style.setProperty('--yk-scale',String(1/scale));
    if(b.hidden || !ready) b.removeAttribute('data-yk-entry-attention');
    else hintEntry(b,target,playable);
    if(b.__entryDrag || !edges.length) return;
    var anchor=b.__entryAnchor || {edge:'bottom',t:1};
    var chosen=edges.find(function(e){return e.name===anchor.edge;}) || edges[0];
    b.setAttribute('data-yk-entry-edge',chosen.name);
    setEntryPosition(b,{x:chosen.x1+(chosen.x2-chosen.x1)*anchor.t,y:chosen.y1+(chosen.y2-chosen.y1)*anchor.t});
  }
  function setEntryPosition(b,p) { b.style.setProperty('left',p.x+'px','important');b.style.setProperty('top',p.y+'px','important'); }
  function sync(value) { if (localSync) localSync(value); }
  function wake() {
    if (!surface) return;
    surface.setAttribute('data-visible','true'); clearTimeout(idle);
    if (selected && !selected.paused && surface.querySelector('[data-yk-rates]').hidden) idle=setTimeout(function() { if (surface && selected && !selected.paused && !selected.seeking) surface.setAttribute('data-visible','false'); },4000);
  }
  function select(v, preservePlayback) {
    if (!v.isConnected) return;
    if (viewport().h * viewport().scale < 180) { send({type:'TOAST',message:'当前区域太小，请先收起面板或使用网页播放'}); return; }
    // Transfer style/control ownership before capturing the floating baseline.
    // A resumed fullscreen presentation may already own this same video.
    if(theaterVideo)restoreTheater();
    var previous=window.__yiqikanSelectedVideo || (window.__yiqikanCurrentVideo && window.__yiqikanCurrentVideo());
    if (selected) restore(!preservePlayback);
    selected=v; selectedSource=v.currentSrc || v.src || ''; controlsBefore=v.controls;
    window.__yiqikanSelectedVideo=v;
    selectedBiliPage=biliPage(location);
    send({type:'PLAYER_SELECTED',title:document.title || '当前视频',ratio:v.videoWidth/v.videoHeight||16/9});
    if(previous && previous!==v) previous.pause();
    var r=v.getBoundingClientRect();
    cover=document.createElement('div'); cover.setAttribute('data-yk-placeholder','');
    cover.style.cssText='width:'+r.width+'px;height:'+r.height+'px;background:#17191f;color:white;display:flex;align-items:center;justify-content:center;';
    cover.appendChild(button('视频在小窗播放 · 收回',function() { restore(true); }));
    v.parentNode.insertBefore(cover,v); unclip(v,changed);
    saveLayout(changed,v,defaultBox(v.videoWidth/v.videoHeight || 16/9)); v.controls=false;
    surface=document.createElement('div'); surface.setAttribute('data-yk-player','');
    surface.innerHTML='<div data-yk-controls><div data-yk-top><div data-yk-drag role="button" aria-label="拖动播放器"></div></div><div data-yk-center><span data-yk-status role="status"></span></div><div data-yk-bottom><input data-yk-seek type="range" min="0" max="1" step="0.1" aria-label="异起看播放进度"><div data-yk-actions><span data-yk-time></span></div></div><div data-yk-resize role="button" aria-label="缩放播放器"></div></div>';
    surface.querySelector('[data-yk-drag]').innerHTML=icon('grip');
    surface.querySelector('[data-yk-resize]').innerHTML=icon('resize');
    var togglePlay=function() {
      if (window.__isHost === false) {
        var resume=v.paused;
        if(resume && window.__yiqikanResumeInGesture) window.__yiqikanResumeInGesture();
        send({type:'PLAYER_CONTROL',action:resume?'resume':'pause'});
      }
      else sync({paused:!v.paused});
    };
    surface.querySelector('[data-yk-center]').appendChild(iconButton('异起看播放','play',togglePlay));
    surface.querySelector('[data-yk-top]').appendChild(iconButton('关闭异起看小窗','close',function() { restore(true); }));
    var actions=surface.querySelector('[data-yk-actions]');
    var playButton=iconButton('异起看暂停','pause',togglePlay); actions.insertBefore(playButton,actions.firstChild);
    var rateMenu=document.createElement('div'); rateMenu.setAttribute('data-yk-rates',''); rateMenu.hidden=true;
    [.75,1,1.25,1.5,2].forEach(function(rate) { rateMenu.appendChild(button(rate+'×',function() { sync({playbackRate:rate}); rateMenu.hidden=true; })); });
    var rateButton=button('异起看倍速',function() { if(window.__isHost===false) return; rateMenu.hidden=!rateMenu.hidden; });
    rateButton.setAttribute('data-yk-rate',''); actions.appendChild(rateButton);
    if(window.__yiqikanPictureInPicturePlatform) actions.appendChild(playerPictureInPictureButton());
    actions.appendChild(iconButton('异起看全屏','fullscreen',function() { send({type:'REQUEST_FULLSCREEN'}); }));
    // Anchor the menu to the whole picture, so wrapped rows can use its height.
    surface.appendChild(rateMenu);
    var slider=surface.querySelector('[data-yk-seek]'), sliding=false, pendingSeek=null;
    function paintSeek(value) {
      slider.style.setProperty('--yk-progress',Math.max(0,Math.min(100,value/Number(slider.max)*100))+'%');
      surface.querySelector('[data-yk-time]').textContent=time(value)+' / '+time(v.duration);
    }
    slider.addEventListener('pointerdown',function() { if(!slider.disabled) { sliding=true; pendingSeek=null; clearTimeout(idle); } });
    slider.addEventListener('input',function() { sliding=true; pendingSeek=null; clearTimeout(idle); paintSeek(Number(slider.value)); });
    slider.addEventListener('change',function() {
      if (window.__isHost !== false && isFinite(v.duration)) {
        var target=Number(slider.value);
        pendingSeek={time:target,origin:v.currentTime,at:Date.now()};
        sync({currentTime:target,paused:v.paused});
      }
      sliding=false; wake();
    });
    slider.addEventListener('pointerup',function() { setTimeout(function() {
      if(selected===v && surface && sliding) { sliding=false; surface.__update(); wake(); }
    },0); });
    slider.addEventListener('pointercancel',function() { sliding=false; pendingSeek=null; surface.__update(); wake(); });
    function captureBox() {
      if(!root)return;
      var r=v.getBoundingClientRect();box={x:r.x,y:r.y,w:r.width,h:r.height,ratio:r.width/r.height};
    }
    var handle=surface.querySelector('[data-yk-drag]');
    var drag=bindPlayerGesture(handle,surface,function(dx,dy) {
      if(!root)send({type:'PLAYER_DRAG',dx:dx,dy:dy});
      else {var scale=uiScale();box.x+=dx/scale;box.y+=dy/scale;constrain(box);resizeSelected('float');}
    },function() {
      if(!root)send({type:'PLAYER_DRAG',end:true});
      else {settleBox(box);resizeSelected('float');}
    },function(){return pinchActive || fullscreen;},captureBox);
    var resizeHandle=surface.querySelector('[data-yk-resize]');
    function resizeBy(dx,dy,factor) {
      if(fullscreen) return;
      if(!root) send({type:'PLAYER_RESIZE',dx:dx,dy:dy,factor:factor});
      else { box=resizedBox(box,dx,dy,factor); resizeSelected('float'); }
    }
    var resizing=bindPlayerGesture(resizeHandle,surface,function(dx,dy) {
      var scale=root?uiScale():1;resizeBy(dx/scale,dy/scale);
    },null,function(){return pinchActive || fullscreen;},captureBox);
    var pointers=new Map(), pinchDistance=0, pinchActive=false;
    function distance() { var p=Array.from(pointers.values()); return p.length===2?Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y):0; }
    surface.addEventListener('pointerdown',function(e) {
      surface.__suppressPlayerClick=false;
      pointers.set(e.pointerId,{x:e.screenX,y:e.screenY});
      if(pointers.size===2 && !fullscreen) { captureBox();pinchDistance=distance(); pinchActive=true;surface.__suppressPlayerClick=true; drag.cancel(); resizing.cancel(); clearTimeout(idle); pointers.forEach(function(_,id) { surface.setPointerCapture(id); }); e.preventDefault(); e.stopPropagation(); }
    },true);
    surface.addEventListener('pointermove',function(e) {
      if(!pointers.has(e.pointerId)) return;
      pointers.set(e.pointerId,{x:e.screenX,y:e.screenY});
      if(pinchActive && pointers.size===2) { var d=distance();surface.__suppressPlayerClick=true; if(pinchDistance>0) resizeBy(0,0,d/pinchDistance); pinchDistance=d; e.preventDefault(); e.stopPropagation(); }
    },true);
    function endPinch(e) { pointers.delete(e.pointerId); if(pinchActive) { e.stopPropagation(); if(pointers.size<2) { pinchActive=false; pinchDistance=0; wake(); } } }
    surface.addEventListener('pointerup',endPinch,true); surface.addEventListener('pointercancel',endPinch,true);
    surface.addEventListener('lostpointercapture',function(e){if(!e.currentTarget.hasPointerCapture(e.pointerId))endPinch(e);},true);
    document.documentElement.appendChild(surface); box=defaultBox(v.videoWidth/v.videoHeight || 16/9); resizeSelected('float');
    surface.addEventListener('click',function(e) {
      e.stopPropagation();
      if(e.target.closest('button,input,[data-yk-drag],[data-yk-resize],[data-yk-rates]')) return;
      if(fullscreen) { send({type:'TOGGLE_CONTROLS'}); return; }
      if(!rateMenu.hidden) { rateMenu.hidden=true; wake(); return; }
      if(surface.getAttribute('data-visible')==='false') wake();
      else if(!v.paused && !v.seeking && rateMenu.hidden) { clearTimeout(idle); surface.setAttribute('data-visible','false'); }
    });
    v.addEventListener('click',wake);
    setTimeout(function() {
      if (selected!==v || mode!=='float' || !surface) return;
      var actual=v.getBoundingClientRect(), expected=surface.getBoundingClientRect();
      if (Math.abs(actual.left-expected.left)>4 || Math.abs(actual.top-expected.top)>4 || Math.abs(actual.width-expected.width)>4 || Math.abs(actual.height-expected.height)>4) {
        restore(true); send({type:'TOAST',message:'这个网页暂不支持小窗，已恢复网页播放'});
      }
    },300);
    var waitingSince=0;
    surface.__update=function() {
      if (!selected) return;
      var label='异起看'+(window.__isHost===false ? (v.paused?'继续跟播':'本机暂停') : (v.paused?'播放':'暂停'));
      surface.setAttribute('data-paused',String(v.paused));
      var playerRect=surface.getBoundingClientRect();
      var compact=playerRect.width*uiScale()<240;
      surface.setAttribute('data-compact',String(compact));
      surface.setAttribute('data-short',String(playerRect.height*uiScale()<164));
      surface.querySelector('[data-yk-center] button').setAttribute('aria-label',label);
      playButton.setAttribute('aria-label',label);
      if(playButton.__paused!==v.paused) { playButton.innerHTML=icon(v.paused?'play':'pause'); playButton.__paused=v.paused; }
      slider.disabled=window.__isHost===false || !isFinite(v.duration) || v.duration<=0 || !v.seekable || !v.seekable.length;
      if(pendingSeek && ((!v.seeking && v.readyState>=2 && Math.abs(v.currentTime-pendingSeek.time)<.5
        && (v.currentTime!==pendingSeek.origin || Math.abs(pendingSeek.time-pendingSeek.origin)<.05)) || Date.now()-pendingSeek.at>10000)) pendingSeek=null;
      if (!sliding) { slider.max=isFinite(v.duration)&&v.duration>0?v.duration:1; slider.value=pendingSeek?pendingSeek.time:v.currentTime; }
      slider.style.setProperty('--yk-progress',Math.max(0,Math.min(100,Number(slider.value)/Number(slider.max)*100))+'%');
      rateButton.disabled=window.__isHost===false;
      rateButton.textContent=(v.playbackRate || 1)+'×';
      if (!sliding) surface.querySelector('[data-yk-time]').textContent=time(pendingSeek?pendingSeek.time:v.currentTime)+(compact?'':' / '+(isFinite(v.duration)&&v.duration>0?time(v.duration):'--:--'));
      var waiting=!v.paused && v.readyState<3;
      if(waiting && !waitingSince) waitingSince=Date.now(); if(!waiting) waitingSince=0;
      // A short looping clip seeks to zero internally. It must not reveal the
      // controls every lap or reset the idle timer on each "playing" event.
      var seeking=v.seeking && !(v.loop && v.currentTime<.3 && !sliding);
      var showWaiting=waiting && Date.now()-waitingSince>800;
      surface.querySelector('[data-yk-status]').textContent=v.error?'播放暂时不可用，可收回到网页':seeking?'正在跳转':waiting && Date.now()-waitingSince>8000?'加载较慢，可收回到网页':showWaiting?'正在加载':'';
      var blocked=v.paused || seeking || showWaiting || Boolean(v.error);
      if (blocked) { wake(); clearTimeout(idle); }
      else if(surface.__blocked) wake();
      surface.__blocked=blocked;
    };
    ['play','pause','timeupdate','seeking','seeked','loadedmetadata','waiting','playing','error','ratechange'].forEach(function(event) {
      var callback=function() { if(selected===v && surface) { surface.__update(); if(event==='play') wake(); } };
      v.addEventListener(event,callback); selectedListeners.push({video:v,event:event,callback:callback});
    });
    // This call remains in the original trusted click, important on iOS.
    if (window.__isHost !== false && !preservePlayback) sync({paused:false});
    else send({type:'REQUEST_RESYNC'});
    scan(); wake();
  }
  function time(n) { n=Math.max(0,Math.floor(n || 0)); return (n>=3600?Math.floor(n/3600)+':':'')+String(Math.floor(n/60)%60).padStart(2,'0')+':'+String(n%60).padStart(2,'0'); }
  function scan() {
    if (!document.body) return;
    // Bilibili can leave the previous player connected but hidden after an SPA switch.
    if(selectedBiliPage && !selected && !theaterVideo && selectedBiliPage!==biliPage(location)) {
      window.__yiqikanSelectedVideo=null;
      selectedBiliPage='';
    }
    if(hosted && !hosted.isConnected) expireFrame();
    if(theaterVideo && !theaterVideo.isConnected){restoreTheater();send({type:'PLAYER_EXPIRED'});}
    // A new document can arrive while Android is still displaying the video in PiP.
    // Fit its player when it becomes available, even without a new native mode event.
    if(pendingFullscreen || (root && window.__yiqikanAndroidPip && !fullscreen && !theaterVideo)) {
      var video=window.__yiqikanCurrentVideo && window.__yiqikanCurrentVideo();
      if(video) setFullscreen(true,video);
      else if(root && !hosted) {
        var iframe=playerIframes()[0];
        if(iframe)showIframe(iframe.contentWindow,'fullscreen');
      }
    }
    var showEntries=!selected && !hosted && !theaterVideo;
    var videos=document.querySelectorAll('video,bwp-video');
    var current=window.__yiqikanCurrentVideo && window.__yiqikanCurrentVideo();
    var shadow=current && current.ownerDocument===document && current.isConnected &&
      current.getRootNode?.().host && !window.__yiqikanInactiveFrame ? current : null;
    if(shadow) videos=Array.from(videos).concat(shadow);
    entries.forEach(function(entry,v) { if (!v.isConnected || (v!==shadow && v.getRootNode?.().host)) { if(!root) send({type:'PLAYER_CANDIDATE',id:entry.getAttribute('data-yk-entry'),visible:false,ready:false}); entry.remove(); entries.delete(v); } });
    for (var i=0;i<videos.length;i++) {
      var v=videos[i]; if (v.VideoTogetherDisabled) continue;
      var r=showEntries?v.getBoundingClientRect():null;
      if (!entries.has(v)) {
        (function(video) {
          var b=entryButton(function(event) {
            if(root && event.isTrusted && canConfirmBili()) {
              var page=biliPage(location);
              if(page) {
                // A tap selects the player, but cannot relabel a fresh stream
                // with the old BV while a link navigation is still settling.
                var intent=biliSelection;
                if(!intent || !intent.from || performance.now()>intent.deadline || (page!==intent.from && page!==intent.to)) {
                  biliSelection={stamp:mediaStamp(video),to:page,deadline:performance.now()+biliSelectionTimeout};
                }
                if(window.__resetVideoSync) window.__resetVideoSync();
              }
            }
            if (window.__yiqikanLandscapeBrowse) {
              window.__yiqikanSelectedVideo=video;
              selectedBiliPage=biliPage(location);
              if(biliSelection) reportMedia({frameId:frameId,payload:{}},video);
              if (window.__isHost !== false && video.paused) sync({ paused: false });
              send({ type: 'REQUEST_FULLSCREEN' });
              return;
            }
            select(video);
          });
          document.documentElement.appendChild(b); entries.set(video,b);
        })(v);
      }
      var b=entries.get(v), vp=viewport(), ready=Boolean(localSync && (v.currentSrc || v.src || v.querySelector('source')));
      var allowed=typeof v.play==='function' && typeof v.pause==='function' && (!window.__yiqikanIsVideoCandidate || window.__yiqikanIsVideoCandidate(v));
      var visible=allowed && showEntries && r.width>=100 && r.height>=60 && r.bottom>vp.y && r.top<vp.y+vp.h && getComputedStyle(v).visibility!=='hidden';
      var playable=v.readyState>=3 && !v.error && !v.ended;
      placeEntry(b,r,visible,ready,v,playable);
      if(!root) {
        // A child frame cannot paint outside its own bounds. Put its entry below
        // the parent iframe when the local video leaves no room for the badge.
        var candidateVisible=visible && b.hidden, state=String(candidateVisible)+':'+String(ready)+':'+String(playable);
        if(b.__candidateState!==state) { b.__candidateState=state; send({type:'PLAYER_CANDIDATE',id:b.getAttribute('data-yk-entry'),visible:candidateVisible,ready:ready,playable:playable}); }
      }
    }
    var candidates=root && showEntries?playerIframes():[];
    frameEntries.forEach(function(candidate,key) {
      var iframe=iframeFor(candidate.source);
      if(!iframe) { candidate.button.remove(); frameEntries.delete(key); return; }
      // Keep the original iframe usable while its injected playback bridge is
      // loading; an unready relayed badge must not replace the working entry.
      var fallback=!candidate.ready && candidates.indexOf(iframe)>=0;
      var visible=candidate.visible && showEntries && !fallback;
      placeEntry(candidate.button,visible?iframe.getBoundingClientRect():null,visible,candidate.ready,iframe,candidate.playable);
    });
    if(root) {
      iframeEntries.forEach(function(b,f){if(!f.isConnected){b.remove();iframeEntries.delete(f);}});
      candidates.forEach(function(f){
        var b=iframeEntries.get(f);if(!b){b=entryButton(function(){
          if (window.__yiqikanLandscapeBrowse) {
            showIframe(f.contentWindow, 'fullscreen');
            send({ type: 'REQUEST_FULLSCREEN' });
            return;
          }
          openIframe(f);
        });iframeEntries.set(f,b);document.documentElement.appendChild(b);}
        var relayedEntry=false;
        frameEntries.forEach(function(candidate){if(candidate.source===f.contentWindow && candidate.visible && candidate.ready)relayedEntry=true;});
        var r=f.getBoundingClientRect(),visible=!selected&&!hosted&&!theaterVideo&&!relayedEntry&&!(current && current.ownerDocument===document && !supplementalVideo(current))&&!mediaFrames.has(children.get(f.contentWindow));
        var childPlayable=current && current.ownerDocument===f.contentDocument && current.readyState>=3 && !current.error && !current.ended;
        placeEntry(b,r,visible,true,f,childPlayable);b.setAttribute('aria-label',entryLabel+'，保留网页控件');b.title='打开网页播放器，保留原网站播放控件';
      });
      iframeEntries.forEach(function(b,f){if(candidates.indexOf(f)<0)hideEntry(b);});
    }
    if (selected && (!selected.isConnected || (selected.currentSrc || selected.src || '')!==selectedSource)) { var previousMode=mode;if(window.__resetVideoSync) window.__resetVideoSync(); restore(true,true); send({type:'PLAYER_EXPIRED',previousMode:previousMode,message:'视频已切换'}); }
    if (surface && surface.__update) surface.__update();
    refreshPictureInPictureControls();
    if(root && activeFrame===frameId)reportMedia({frameId:frameId,payload:{}},current);
  }
  function pauseAll() {
    if(window.__resetVideoSync)window.__resetVideoSync();
    document.querySelectorAll('video,bwp-video').forEach(function(v){try{v.pause();}catch(_){}});
    if(localSync)localSync({paused:true});
    down({kind:'command',frameId:activeFrame,method:'pauseAll'});
  }
  function present(value) {
    if(root && activeFrame!==frameId){down({kind:'command',frameId:activeFrame,method:'present',value:value});return;}
    var v=window.__yiqikanCurrentVideo && window.__yiqikanCurrentVideo();
    if(!v || v.ownerDocument!==document || v.readyState<1)return;
    if(value==='floating' || value==='fullscreen'){select(v,true);if(value==='fullscreen')window.__yiqikanPlayer.fullscreen(true);}
  }
  var followTask=null;
  function readDirectoryRule() {
    try {
      return (window.__yiqikanSiteRules && window.__yiqikanSiteRules.episodeDirectory && window.__yiqikanSiteRules.episodeDirectory()) || null;
    } catch(_) { return null; }
  }
  function directoryButtons(scope, selector) {
    try {
      var nodes=scope.querySelectorAll(selector);
      if(nodes.length>100)return [];
      return Array.from(nodes).filter(function(node) {
        return node instanceof HTMLButtonElement
          && !node.matches(':disabled') && (!node.form || node.type==='button')
          && !node.closest('[inert],[aria-disabled="true"]')
          && node.getClientRects().length && getComputedStyle(node).visibility==='visible';
      });
    } catch(_) { return []; }
  }
  function directoryStep(config, expectedLabel) {
    var lists=document.querySelectorAll(config.listSelector);
    if(lists.length!==1)return {};
    var directory=lists[0];
    var panel=directory.closest(config.dialogSelector);
    if(!panel)return {};
    var titles=directoryButtons(directory,config.episodeSelector).filter(function(node) {
      return episodeIdentity(node.title)===episodeIdentity(expectedLabel);
    });
    if(titles.length)return {episode:titles.length===1?titles[0]:null,ambiguous:titles.length>1};

    var date=String(expectedLabel || '').match(/^(\d{4})-(\d{2})-(\d{2})(?:\s|$)/);
    if(!date)return {};
    var year=date[1],month=date[2],day=date[3];
    var tabs=directoryButtons(panel,config.tabSelector);
    var monthPrefix=year+'年'+Number(month)+'月';
    var months=tabs.filter(function(node){return String(node.textContent || '').trim().indexOf(monthPrefix)===0;});
    if(months.length!==1)return {};
    if(months[0].getAttribute('aria-selected')==='false')return {group:months[0]};

    var days=tabs.filter(function(node){return /^\d{4}-\d{2}-\d{2}$/.test(node.title);});
    if(days.length) {
      var dayTitle=year+'-'+month+'-'+day;
      var matching=days.filter(function(node){return node.title===dayTitle;});
      if(matching.length)return matching.length===1 && matching[0].getAttribute('aria-selected')==='false'?{group:matching[0]}:{};
      var more=directoryButtons(directory,config.moreSelector).filter(function(node){return String(node.textContent || '').trim()===config.moreLabel;});
      if(more.length===1)return {group:more[0],key:days.map(function(node){return node.title;}).join('|')};
      return {};
    }

    var target=Number(month)*100+Number(day);
    var weeks=tabs.filter(function(node) {
      var range=String(node.textContent || '').trim().match(/^(\d{1,2})月(\d{1,2})日\s*[–-]\s*(?:(\d{1,2})月)?(\d{1,2})日$/);
      if(!range)return false;
      var startMonth=range[1],startDay=range[2],endMonth=range[3],endDay=range[4];
      var start=Number(startMonth)*100+Number(startDay);
      var end=Number(endMonth || startMonth)*100+Number(endDay);
      return start<=end?target>=start && target<=end:target>=start || target<=end;
    });
    if(weeks.length===1 && weeks[0].getAttribute('aria-selected')==='false')return {group:weeks[0]};
    return {};
  }
  function closeEpisodeDirectory(config) {
    if(!config)return;
    try {
      var closeBtns=directoryButtons(document,config.closeSelector);
      if(closeBtns.length===1)clickFollowControl(closeBtns[0]);
    } catch(_) {}
  }
  function finishFollowMedia(task, closeDialog, closeDelayMs) {
    var shouldClose=Boolean(closeDialog && task && task.opened && task.directory);
    var config=task && task.directory;
    if(followTask===task) {
      clearTimeout(task.timer);
      followTask=null;
    }
    if(shouldClose && config) {
      if(closeDelayMs)setTimeout(function(){closeEpisodeDirectory(config);},closeDelayMs);
      else closeEpisodeDirectory(config);
    }
  }
  function cancelFollowMedia(closeDialog) {
    var task=followTask;
    if(!task)return;
    clearTimeout(task.timer);
    followTask=null;
    if(closeDialog!==false && task.opened && task.directory)closeEpisodeDirectory(task.directory);
  }
  function canFollow(task) {
    var sameLocation=task.directory?location.pathname===task.path:location.href===task.page;
    return followTask===task && root && window.__isHost===false && window.__canNavigate===false
      && !document.hidden && sameLocation && Date.now()<task.deadline;
  }
  function clickable(node) {
    var r=node.getBoundingClientRect();
    return node.isConnected && r.width>0 && r.height>0 && getComputedStyle(node).visibility!=='hidden'
      && !node.closest('[disabled],[aria-disabled="true"],[inert]');
  }
  function clickFollowControl(node) {
    var allowed=window.__canNavigate;window.__canNavigate=true;
    try{node.click();}finally{window.__canNavigate=allowed;}
  }
  function attemptFollow(task) {
    if(!canFollow(task)){if(followTask===task)finishFollowMedia(task,true,0);return false;}
    var config=task.directory?readDirectoryRule():null;
    if(task.directory && !config){finishFollowMedia(task,true,0);return false;}
    var expected=task.episode, options=episodeOptions(), nodes=options.filter(clickable);
    var matches=nodes.filter(function(n){return episodeIdentity(label(n))===episodeIdentity(expected.label);});
    // Match an existing page control; never copy a host's tokenized iframe/CDN URL.
    var exact=matches.filter(function(n){return expected.url && n.href===expected.url;});
    var direct=exact.length===1?exact[0]:matches.length===1?matches[0]:null;
    // Ambiguous controls must not fall through to another click strategy.
    if(!direct && matches.length){finishFollowMedia(task,true,0);return false;}
    var step=config && !direct?directoryStep(config,expected.label):null;
    if(step && step.ambiguous){finishFollowMedia(task,true,0);return false;}
    var node=direct || (step && step.episode) || null;
    if(!node) {
      if(config) {
        var groupKey=step && step.group?(step.key || String(step.group.textContent || '').replace(/\s+/g,' ').trim()):'';
        if(step && step.group && !task.openedGroups.has(groupKey)) {
          task.openedGroups.add(groupKey);
          clickFollowControl(step.group);
        } else if(!task.opened && !directoryButtons(document,config.closeSelector).length) {
          var expandBtns=directoryButtons(document,config.expandSelector);
          if(expandBtns.length>1){finishFollowMedia(task,true,0);return false;}
          if(expandBtns.length===1){task.opened=true;clickFollowControl(expandBtns[0]);}
        }
        if(!canFollow(task)){if(followTask===task)finishFollowMedia(task,true,0);return false;}
        if(++task.attempts>=25){finishFollowMedia(task,true,0);return false;}
        task.timer=setTimeout(function(){attemptFollow(task);},300);
        return true;
      }
      var named=/^(第\s*\d+\s*[集话期]|EP\s*\d+|P\s*\d+)$/i.test(expected.label);
      var known=options.some(function(n){return n.matches(episodeSelector)&&episodeIdentity(label(n))===episodeIdentity(expected.label);});
      if(!named && !known){cancelFollowMedia();return false;}
      if(!task.opened) {
        var menus=Array.from(document.querySelectorAll('button,[role="button"],a')).filter(function(n){return clickable(n) && /^(选集|展开选集)$/.test(label(n)) && (!n.href || /^https?:/.test(n.href));});
        if(menus.length>1){cancelFollowMedia();return false;}
        if(menus.length===1){task.opened=true;clickFollowControl(menus[0]);}
      }
      // The menu may cancel the task or change the document synchronously.
      if(!canFollow(task)){if(followTask===task)cancelFollowMedia();return false;}
      if(++task.attempts>=20){cancelFollowMedia();return false;}
      task.timer=setTimeout(function(){attemptFollow(task);},250);
      return true;
    }
    if(node.href && !/^https?:/.test(node.href)){finishFollowMedia(task,true,0);return false;}
    var current=currentEpisode();
    if(current && episodeIdentity(current.label)===episodeIdentity(expected.label)
      && (!current.url || !node.href || current.url===node.href)) {
      finishFollowMedia(task,true,0);
      // The requested episode can already be selected while its iframe is
      // loading. Clicking it again would restart the same page/player.
      if(mediaKey && lastMediaContext && lastMediaContext.ready) {
        emitNative({frameId:activeFrame,payload:Object.assign({type:'MEDIA_CONTEXT'},lastMediaContext)});
      }
      return true;
    }
    if(node.href)emitNative({frameId:activeFrame,payload:{type:'PLAYER_EPISODE_NAVIGATION',url:node.href}});
    if(!canFollow(task)){if(followTask===task)finishFollowMedia(task,true,0);return false;}
    var control=mediaContext.activationTarget(node);
    if(!control || !clickable(control)){finishFollowMedia(task,true,0);return false;}
    var selectedTitle=step && step.episode===node && node.title?node.title:label(node);
    pendingEpisode={label:selectedTitle,url:node.href || undefined};
    var shouldClose=Boolean(task.opened && config);
    // Complete this task before the website can synchronously reenter us.
    cancelFollowMedia(false);
    clickFollowControl(control);
    if(shouldClose)setTimeout(function(){closeEpisodeDirectory(config);},150);
    return true;
  }
  function followMedia(media) {
    cancelFollowMedia();
    if(!media || !media.episode || typeof media.episode.label!=='string' || !media.episode.label.trim())return false;
    var directory=readDirectoryRule();
    var task={
      episode:{label:media.episode.label,url:media.episode.url},
      page:location.href,
      path:location.pathname,
      directory:directory,
      deadline:Date.now()+(directory?8000:5000),
      opened:false,
      openedGroups:new Set(),
      attempts:0,
      timer:null
    };
    followTask=task;
    return attemptFollow(task);
  }
  var sourceFollowTask=null;
  function normSource(value) { return String(value || '').replace(/\s+/g,'').toLowerCase(); }
  function readSourceRule() {
    try {
      var res=window.__yiqikanSiteRules && window.__yiqikanSiteRules.playbackSource && window.__yiqikanSiteRules.playbackSource();
      return res && res.status==='applied' && res.value && res.value.controls ? res.value : null;
    } catch(_) { return null; }
  }
  function closeSourceDialog(controls) {
    try {
      var dialogs=document.querySelectorAll(controls.dialogSelector);
      for(var i=0;i<dialogs.length;i++) {
        if(!clickable(dialogs[i]) || !dialogs[i].querySelector(controls.optionSelector))continue;
        var closeBtn=dialogs[i].querySelector(controls.closeSelector);
        if(closeBtn && clickable(closeBtn)){clickFollowControl(closeBtn);return;}
      }
    } catch(_) {}
  }
  function finishSourceFollow(task, outcome) {
    var shouldClose=Boolean(task && task.opened && task.controls);
    var controls=task && task.controls;
    var targetLabel=task && task.targetLabel || '';
    if(sourceFollowTask===task) {
      clearTimeout(task.timer);
      sourceFollowTask=null;
    }
    if(shouldClose && controls) {
      setTimeout(function(){closeSourceDialog(controls);}, outcome==='switched'?150:0);
    }
    if(outcome && targetLabel) {
      emitNative({frameId:activeFrame,payload:{type:'PLAYER_SOURCE_FOLLOW_RESULT',targetLabel:targetLabel,outcome:outcome}});
    }
  }
  function cancelFollowSource() {
    if(sourceFollowTask) {
      clearTimeout(sourceFollowTask.timer);
      sourceFollowTask=null;
    }
  }
  function canFollowSource(task) {
    return sourceFollowTask===task && root && window.__isHost===false && window.__canNavigate===false
      && !document.hidden && location.pathname===task.path && Date.now()<task.deadline;
  }
  function attemptFollowSource(task) {
    if(!canFollowSource(task)){if(sourceFollowTask===task)finishSourceFollow(task,'timeout');return false;}
    var rule=readSourceRule();
    if(!rule){finishSourceFollow(task,'unsupported');return false;}
    var controls=rule.controls;
    task.controls=controls;
    if(rule.current && normSource(rule.current.label)===normSource(task.targetLabel)) {
      finishSourceFollow(task,'already_matched');
      return true;
    }
    var dialogs=Array.from(document.querySelectorAll(controls.dialogSelector)).filter(function(d){
      return clickable(d) && d.querySelector(controls.optionSelector);
    });
    var options=[];
    for(var i=0;i<dialogs.length;i++) {
      var found=dialogs[i].querySelectorAll(controls.optionSelector);
      for(var j=0;j<found.length && options.length<64;j++) if(clickable(found[j])) options.push(found[j]);
    }
    if(!options.length) {
      if(!task.opened) {
        var openBtns=Array.from(document.querySelectorAll(controls.openSelector)).filter(function(n){
          if(!clickable(n))return false;
          if(controls.openLabel && label(n)!==controls.openLabel)return false;
          return true;
        });
        if(openBtns.length!==1) {
          openBtns=Array.from(document.querySelectorAll(controls.badgeSelector)).filter(function(n){
            return clickable(n) && (!controls.badgeRequireSelector || Boolean(n.querySelector(controls.badgeRequireSelector)));
          });
        }
        if(openBtns.length>1){finishSourceFollow(task,'ambiguous');return false;}
        if(openBtns.length===1){task.opened=true;clickFollowControl(openBtns[0]);}
      }
      if(!canFollowSource(task)){if(sourceFollowTask===task)finishSourceFollow(task,'timeout');return false;}
      if(++task.attempts>=20){finishSourceFollow(task,'timeout');return false;}
      task.timer=setTimeout(function(){attemptFollowSource(task);},250);
      return true;
    }
    var matches=options.filter(function(n){
      var labelNode=controls.optionLabelSelector?n.querySelector(controls.optionLabelSelector):n;
      var text=String(labelNode && labelNode.textContent || '').replace(/\s+/g,' ').trim().slice(0,controls.maxChars);
      return normSource(text)===normSource(task.targetLabel);
    });
    if(matches.length===0){finishSourceFollow(task,'not_found');return false;}
    if(matches.length>1){finishSourceFollow(task,'ambiguous');return false;}
    var targetNode=matches[0];
    if(targetNode.matches(controls.activeSelector) || Boolean(targetNode.querySelector(controls.activeSelector))) {
      finishSourceFollow(task,'already_matched');
      return true;
    }
    clickFollowControl(targetNode);
    finishSourceFollow(task,'switched');
    return true;
  }
  function followSource(source) {
    cancelFollowSource();
    if(!source || typeof source.label!=='string' || !source.label.trim())return false;
    var rule=readSourceRule();
    if(!rule) {
      emitNative({frameId:activeFrame,payload:{type:'PLAYER_SOURCE_FOLLOW_RESULT',targetLabel:source.label.trim(),outcome:'unsupported'}});
      return false;
    }
    var task={targetLabel:source.label.trim(),path:location.pathname,deadline:Date.now()+5000,opened:false,attempts:0,timer:null,controls:rule.controls};
    sourceFollowTask=task;
    return attemptFollowSource(task);
  }
  var localSync=null,localQuery=null;
  function attach() {
    var bridge=window.ReactNativeWebView && window.ReactNativeWebView.postMessage;
    if (bridge && !bridge.__ykTransport) {
      if(root) nativePost=bridge.bind(window.ReactNativeWebView);
      window.ReactNativeWebView.postMessage=transport;
      if(root) send({type:'PLAYER_DOCUMENT'});
    }
    if (window.__syncCmd && !window.__syncCmd.__ykRouted) {
      localSync=window.__syncCmd;
      window.__syncCmd=function(value) {
        policy();
        if(value.fullscreen===false)clearPendingFullscreen();
        // Presentation belongs to the parent even if the embedded player has
        // a stale bridge or has not finished loading its document.
        if(root && passthrough && hosted && typeof value.fullscreen==='boolean')showIframe(childWindow,value.fullscreen?'fullscreen':'float');
        if (root && activeFrame!==frameId) down({kind:'command',frameId:activeFrame,method:'sync',value:value});
        else localSync(value);
      }; window.__syncCmd.__ykRouted=true;
      // Embedded WebKit documents can throttle their periodic scan. Refresh
      // readiness as soon as the playback bridge arrives. Install styles first
      // when document-start injection ran before <head> was available.
      installCss(); scan();
    }
    if (window.__queryRealtimeStatus && !window.__queryRealtimeStatus.__ykRouted) {
      localQuery=window.__queryRealtimeStatus;
      window.__queryRealtimeStatus=function(id) {
        if (root && activeFrame!==frameId) down({kind:'command',frameId:activeFrame,method:'query',value:id}); else localQuery(id);
      }; window.__queryRealtimeStatus.__ykRouted=true;
    }
  }
  function policy() {
    if (!root) return;
    var values={__isHost:window.__isHost,__canNavigate:window.__canNavigate,__followSyncEnabled:window.__followSyncEnabled,__yiqikanAllowPictureInPicture:window.__yiqikanAllowPictureInPicture,__yiqikanFullscreenPipAvailable:window.__yiqikanFullscreenPipAvailable,__yiqikanShowFullscreenPip:window.__yiqikanShowFullscreenPip,__yiqikanFullscreenPipRightInset:window.__yiqikanFullscreenPipRightInset};
    var key=JSON.stringify(values); if (key!==lastPolicy) { lastPolicy=key; down({kind:'policy',values:values}); }
  }
  function setFullscreen(value, video) {
    if(!value)clearPendingFullscreen();
    if (!selected) {
      if(!value && theaterVideo) {restoreTheater();if(root && hosted)restoreHosted();if(!root)framePresentation('inline');scan();return true;}
      video=video || (window.__yiqikanCurrentVideo && window.__yiqikanCurrentVideo());
      if(value && video) {
        clearPendingFullscreen();
        // A detached decoder supplies playback state only. Styling it would
        // hide the canvas or other surface the site actually displays.
        if(!video.isConnected) return true;
        var firstLayout=theaterVideo!==video;
        if(firstLayout){restoreTheater();theaterVideo=video;theaterControlsBefore=video.controls;}
        updateTheaterControls();
        var bounds=fullBox();
        if(root && video.ownerDocument!==document) {
          // Android injects only the main document. Its same-origin fallback can
          // still style the actual nested video and every containing iframe.
          var child=video.ownerDocument.defaultView;
          var frameBounds={x:0,y:0,w:bounds.w,h:bounds.h};
          try {
            while(child && child!==window) {
              var frame=child.frameElement;if(!frame)break;
              if(frame.ownerDocument===document){showIframe(child,'fullscreen');break;}
              fitTheaterElement(frame,frameBounds,firstLayout);
              child=child.parent;
            }
          }catch(_){}
          bounds=frameBounds;
        }
        fitTheaterElement(video,bounds,firstLayout);
        if(!root)framePresentation('fullscreen');return true;
      }
      if(value)pendingFullscreen=true;
      if(root && !video) {
        var iframe=hosted || playerIframes()[0];
        if(iframe){showIframe(iframe.contentWindow,value?'fullscreen':passthrough?'float':'inline');return true;}
      }
      if(!root)framePresentation(value?'fullscreen':'inline');return false;
    }
    clearPendingFullscreen();
    resizeSelected(value?'fullscreen':'float'); return true;
  }
  window.__yiqikanPlayer={attach:attach,present:present,pauseAll:pauseAll,followMedia:followMedia,cancelFollowMedia:cancelFollowMedia,followSource:followSource,cancelFollowSource:cancelFollowSource,nativeControls:function(ready){nativeControlsReady=ready;updateTheaterControls();},refreshPictureInPicture:function(){policy();refreshPictureInPictureControls();},reportPictureInPicture:reportPictureInPicture,pauseOutsidePictureInPicture:pauseOutsidePictureInPicture,wake:function(){if(root && activeFrame!==frameId)down({kind:'command',frameId:activeFrame,method:'wake'});else wake();},invalidateContext:function(){cancelFollowMedia();cancelFollowSource();mediaKey='';},fullscreen:setFullscreen,restore:function(notify) {
    // Native transitions already own the presentation change. Their teardown
    // must not enqueue a user-close event that can arrive after new media is
    // ready and undo the just-restored fullscreen presentation.
    clearPendingFullscreen();
    if(theaterVideo){restoreTheater();if(root && hosted)restoreHosted();if(notify!==false)send({type:'PLAYER_RELEASED'});return;}
    if(root && passthrough){releaseIframe(notify);return;}
    if (root && activeFrame!==frameId) {
      if(notify===false)restoreHosted();
      down({kind:'command',frameId:activeFrame,method:'restore',value:notify});
    } else restore(notify!==false);
  }};
  function installCss() {
    if (!document.head || document.getElementById('yiqikan-player-css')) return;
    var s=document.createElement('style'); s.id='yiqikan-player-css';
    s.textContent=[
      // Sizes use physical points even on desktop pages zoomed out by WebKit.
      '[data-yk-entry]{all:initial!important;position:fixed!important;z-index:2147483647!important;display:flex!important;align-items:center!important;justify-content:center!important;gap:calc(5px * var(--yk-scale,1))!important;height:calc(44px * var(--yk-scale,1))!important;color:#fff!important;font:600 calc(12px * var(--yk-scale,1)) system-ui!important;cursor:grab!important;touch-action:none!important;user-select:none!important;-webkit-user-select:none!important;-webkit-touch-callout:none!important;-webkit-tap-highlight-color:transparent!important;text-shadow:0 1px 2px rgba(124,45,18,.24)!important;}',
      '[data-yk-entry]::before{content:""!important;position:absolute!important;inset:calc(6px * var(--yk-scale,1)) 0!important;pointer-events:none!important;border-radius:999px!important;background:radial-gradient(82% 70% at 26% -14%,rgba(255,197,84,.44),transparent 74%),linear-gradient(112deg,#ff8d0c -5%,#f97316 30%,#ff5915 68%,#f34134 108%)!important;box-shadow:inset 0 1px 0 rgba(255,211,137,.46),inset 0 -1px 0 rgba(183,48,5,.18),0 2px 4px rgba(97,28,4,.16),0 4px 10px rgba(248,83,15,.2)!important;backdrop-filter:blur(10px) saturate(140%)!important;-webkit-backdrop-filter:blur(10px) saturate(140%)!important;}',
      '@keyframes yk-entry-attention{0%{opacity:0;transform:scale(.98,.96)}20%{opacity:.75}90%,100%{opacity:0;transform:scale(1.09,1.25)}}',
      '@media (prefers-reduced-motion:no-preference){[data-yk-entry][data-yk-entry-attention]::after{content:""!important;position:absolute!important;inset:calc(5px * var(--yk-scale,1)) calc(-1px * var(--yk-scale,1))!important;pointer-events:none!important;border-radius:999px!important;border:calc(2px * var(--yk-scale,1)) solid #fb923c!important;animation:yk-entry-attention 950ms ease-out 3!important;}[data-yk-entry][data-yk-entry-attention="playable"]::after{animation-iteration-count:2!important;}}',
      '[data-yk-entry][data-yk-entry-dragging]{cursor:grabbing!important;}[data-yk-entry]:enabled:active:not([data-yk-entry-dragging])::before{filter:brightness(.94)!important;box-shadow:inset 0 1px 2px rgba(137,43,8,.15),0 1px 3px rgba(249,115,22,.16)!important;}',
      '@media (prefers-reduced-motion:no-preference){[data-yk-entry]::before{transition:transform 120ms ease-out!important;}[data-yk-entry]:enabled:active:not([data-yk-entry-dragging])::before{transform:scale(.96)!important;}}',
      '[data-yk-entry] span,[data-yk-entry] svg{all:unset!important;position:relative!important;flex:none!important;white-space:nowrap!important;pointer-events:none!important;}',
      '[data-yk-entry] svg{width:calc(20px * var(--yk-scale,1))!important;height:calc(20px * var(--yk-scale,1))!important;filter:drop-shadow(0 1px 1px rgba(155,36,7,.17))!important;}',
      '[data-yk-entry][hidden]{display:none!important;}[data-yk-entry]:disabled{opacity:.55!important;}',
      '[data-yk-player]{box-sizing:border-box!important;border-radius:calc(12px * var(--yk-scale,1))!important;box-shadow:0 6px 24px rgba(0,0,0,.3)!important;outline:1px solid rgba(255,255,255,.15)!important;touch-action:none!important;overflow:hidden!important;}',
      '[data-yk-player] *{box-sizing:border-box!important;}',
      '[data-yk-player] button,[data-yk-frame-player] button{all:initial!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;width:calc(40px * var(--yk-scale,1))!important;height:calc(44px * var(--yk-scale,1))!important;flex:none!important;color:#fff!important;font:600 calc(12px * var(--yk-scale,1)) system-ui!important;cursor:pointer!important;pointer-events:auto!important;touch-action:manipulation!important;text-shadow:0 1px 3px rgba(0,0,0,.4)!important;}',
      '[data-yk-frame-player]{z-index:2147483647!important;pointer-events:none!important;background:transparent!important;overflow:hidden!important;border-radius:calc(12px * var(--yk-scale,1))!important;}[data-yk-frame-player][hidden]{display:none!important;}[data-yk-frame-bottom]{position:absolute!important;right:0!important;bottom:0!important;pointer-events:none!important;}',
      '[data-yk-player] [data-yk-system-pip][hidden],[data-yk-frame-player] [data-yk-system-pip][hidden],[data-yk-pip-overlay][hidden]{display:none!important;}',
      '[data-yk-pip-overlay]{all:initial!important;box-sizing:border-box!important;position:fixed!important;z-index:2147483647!important;display:flex!important;align-items:center!important;justify-content:center!important;width:calc(40px * var(--yk-scale,1))!important;height:calc(44px * var(--yk-scale,1))!important;color:white!important;background:rgba(15,18,25,.68)!important;border-radius:calc(8px * var(--yk-scale,1))!important;cursor:pointer!important;}',
      '[data-yk-pip-overlay] svg{display:block!important;width:calc(21px * var(--yk-scale,1))!important;height:calc(21px * var(--yk-scale,1))!important;fill:none!important;stroke:currentColor!important;}',
      '[data-yk-pip-overlay="floating"]{right:calc(42px * var(--yk-scale,1))!important;bottom:0!important;}',
      '[data-yk-pip-overlay="fullscreen"]{width:calc(${FULLSCREEN_ACTION_BUTTON_SIZE}px * var(--yk-scale,1))!important;height:calc(${FULLSCREEN_ACTION_BUTTON_SIZE}px * var(--yk-scale,1))!important;background:transparent!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important;transition:opacity ${FULLSCREEN_HUD_FADE_IN_MS}ms ease-in-out!important;}',
      '[data-yk-pip-overlay="fullscreen"] svg{width:calc(${FULLSCREEN_PIP_ICON_SIZE}px * var(--yk-scale,1))!important;height:calc(${FULLSCREEN_PIP_ICON_SIZE}px * var(--yk-scale,1))!important;}',
      '[data-yk-pip-overlay="fullscreen"]:disabled{opacity:0!important;visibility:hidden!important;pointer-events:none!important;transition:opacity ${FULLSCREEN_HUD_FADE_OUT_MS}ms ease-in-out,visibility 0s ${FULLSCREEN_HUD_FADE_OUT_MS}ms!important;}',
      '[data-yk-player] button:disabled{opacity:.45!important;}[data-yk-player] button:focus-visible,[data-yk-entry]:focus-visible{outline:2px solid #fb923c!important;outline-offset:-3px!important;border-radius:8px!important;}',
      '[data-yk-player] button:active{opacity:.65!important;}',
      '[data-yk-player] svg,[data-yk-frame-player] svg{display:block!important;width:calc(19px * var(--yk-scale,1))!important;height:calc(19px * var(--yk-scale,1))!important;flex:none!important;fill:none!important;stroke:currentColor!important;filter:drop-shadow(0 1px 2px rgba(0,0,0,.45));}',
      '[data-yk-player] svg *,[data-yk-frame-player] svg *,[data-yk-pip-overlay] svg *,[data-yk-entry] svg *{fill:none!important;}',
      '[data-yk-player] svg [fill="currentColor"],[data-yk-frame-player] svg [fill="currentColor"],[data-yk-pip-overlay] svg [fill="currentColor"],[data-yk-entry] svg [fill="currentColor"]{fill:currentColor!important;stroke:none!important;}',
      '[data-yk-controls]{position:absolute!important;inset:0!important;pointer-events:none!important;}',
      '[data-yk-top]{position:absolute!important;left:0!important;right:0!important;top:0!important;height:calc(40px * var(--yk-scale,1))!important;display:flex!important;background:linear-gradient(rgba(0,0,0,.48),transparent)!important;transition:opacity .18s;}',
      '[data-yk-top] button{position:absolute!important;right:0!important;top:0!important;width:calc(40px * var(--yk-scale,1))!important;height:calc(36px * var(--yk-scale,1))!important;}',
      '[data-yk-drag]{position:absolute!important;left:calc(40px * var(--yk-scale,1))!important;right:calc(40px * var(--yk-scale,1))!important;top:0!important;height:calc(28px * var(--yk-scale,1))!important;display:flex!important;align-items:center!important;justify-content:center!important;color:rgba(255,255,255,.8)!important;pointer-events:auto!important;touch-action:none!important;cursor:grab!important;}',
      '[data-yk-drag] svg{width:calc(24px * var(--yk-scale,1))!important;height:calc(20px * var(--yk-scale,1))!important;}',
      '[data-yk-center]{position:absolute!important;inset:0!important;display:flex!important;flex-direction:column!important;justify-content:center!important;align-items:center!important;gap:calc(8px * var(--yk-scale,1))!important;pointer-events:none!important;}',
      '[data-yk-center] button{width:calc(46px * var(--yk-scale,1))!important;height:calc(46px * var(--yk-scale,1))!important;border-radius:50%!important;background:rgba(15,18,25,.42)!important;backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);}',
      '[data-yk-center] button svg{width:calc(24px * var(--yk-scale,1))!important;height:calc(24px * var(--yk-scale,1))!important;}',
      '[data-yk-player][data-paused=false] [data-yk-center] button{display:none!important;}',
      // On a 360pt phone the transparent gradient padding overlaps the center
      // play button. Only real controls should intercept input in this layer.
      '[data-yk-bottom]{position:absolute!important;bottom:0!important;left:0!important;right:0!important;padding:calc(14px * var(--yk-scale,1)) calc(6px * var(--yk-scale,1)) calc(2px * var(--yk-scale,1))!important;background:linear-gradient(transparent,rgba(0,0,0,.64))!important;color:white!important;pointer-events:none!important;transition:opacity .18s;}',
      '[data-yk-seek]{all:initial!important;display:block!important;box-sizing:border-box!important;-webkit-appearance:none!important;appearance:none!important;width:calc(100% - 8px * var(--yk-scale,1))!important;height:calc(28px * var(--yk-scale,1))!important;margin:0 calc(4px * var(--yk-scale,1)) calc(-7px * var(--yk-scale,1))!important;cursor:pointer!important;touch-action:none!important;pointer-events:auto!important;}',
      '[data-yk-seek]::-webkit-slider-runnable-track{height:calc(3px * var(--yk-scale,1));background:linear-gradient(to right,#fb923c var(--yk-progress,0%),rgba(255,255,255,.35) var(--yk-progress,0%));border-radius:99px;}',
      '[data-yk-seek]::-webkit-slider-thumb{-webkit-appearance:none;width:calc(12px * var(--yk-scale,1));height:calc(12px * var(--yk-scale,1));margin-top:calc(-4.5px * var(--yk-scale,1));border-radius:50%;background:#fff;box-shadow:0 0 3px rgba(0,0,0,.3);}',
      '[data-yk-seek]:disabled{opacity:.55!important;}',
      '[data-yk-actions]{display:flex!important;align-items:center!important;gap:0!important;}',
      '[data-yk-time]{flex:1!important;min-width:0!important;white-space:nowrap!important;overflow:hidden!important;text-overflow:ellipsis!important;font:500 calc(10px * var(--yk-scale,1)) system-ui!important;font-variant-numeric:tabular-nums!important;color:rgba(255,255,255,.9)!important;text-shadow:0 1px 3px #000!important;pointer-events:none!important;}',
      '[data-yk-actions] button:last-child{margin-right:calc(15px * var(--yk-scale,1))!important;}',
      '[data-yk-resize]{position:absolute!important;bottom:0!important;right:0!important;width:calc(24px * var(--yk-scale,1))!important;height:calc(28px * var(--yk-scale,1))!important;display:flex!important;align-items:flex-end!important;justify-content:flex-end!important;padding:calc(3px * var(--yk-scale,1))!important;color:rgba(255,255,255,.7)!important;cursor:nwse-resize!important;pointer-events:auto!important;touch-action:none!important;}',
      '[data-yk-resize] svg{width:calc(14px * var(--yk-scale,1))!important;height:calc(14px * var(--yk-scale,1))!important;}',
      '[data-yk-player][data-visible=false] [data-yk-top],[data-yk-player][data-visible=false] [data-yk-center],[data-yk-player][data-visible=false] [data-yk-bottom]{opacity:0!important;pointer-events:none!important;}',
      '[data-yk-player][data-visible=false] button,[data-yk-player][data-visible=false] input{pointer-events:none!important;visibility:hidden!important;}',
      '[data-yk-player][data-visible=false] [data-yk-resize]{opacity:.25!important;}',
      '[data-yk-rates]{position:absolute!important;right:calc(8px * var(--yk-scale,1))!important;bottom:calc(66px * var(--yk-scale,1))!important;display:flex!important;flex-wrap:wrap!important;max-width:calc(100% - 16px * var(--yk-scale,1))!important;max-height:calc(100% - 8px * var(--yk-scale,1))!important;overflow-y:auto!important;touch-action:pan-y!important;background:rgba(17,20,27,.92)!important;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);border:1px solid rgba(255,255,255,.12)!important;border-radius:calc(10px * var(--yk-scale,1))!important;pointer-events:auto!important;padding:calc(3px * var(--yk-scale,1))!important;}',
      '[data-yk-rates] button{width:calc(46px * var(--yk-scale,1))!important;}[data-yk-rates][hidden]{display:none!important;}',
      '[data-yk-player][data-compact=true] [data-yk-rates],[data-yk-player][data-short=true] [data-yk-rates]{bottom:calc(4px * var(--yk-scale,1))!important;}',
      '[data-yk-placeholder] button,[data-yk-frame-placeholder] button{font:500 14px system-ui;color:white;background:#343640;border:0;border-radius:18px;min-height:44px;padding:10px 14px;}',
      '[data-yk-status]{max-width:85%!important;text-align:center!important;font:500 calc(11px * var(--yk-scale,1)) system-ui!important;color:white!important;background:rgba(15,18,25,.7)!important;padding:calc(6px * var(--yk-scale,1)) calc(10px * var(--yk-scale,1))!important;border-radius:8px!important;}',
      '[data-yk-status]:empty{display:none!important;}',
      FULLSCREEN_GUARD_CSS
    ].join('');
    document.head.appendChild(s);
  }
  function refreshLayout() { if(selected)resizeSelected(mode);if(theaterVideo)window.__yiqikanPlayer.fullscreen(true);if(hosted&&root)showIframe(childWindow,fullscreen?'fullscreen':'float');scan(); }
  window.addEventListener('resize',refreshLayout);
  window.addEventListener('scroll',scan,{passive:true});
  // Suppress drag-generated clicks before document capture handlers can toggle
  // native controls or trigger the website. Ordinary trusted taps still pass.
  window.addEventListener('click',function(event) {
    var target=event.target,entry=target && target.closest && target.closest('[data-yk-entry]');
    if(entry && entry.__suppressEntryClick && event.detail!==0) { event.preventDefault();event.stopImmediatePropagation(); }
    var player=target && target.closest && target.closest('[data-yk-player],[data-yk-frame-player]');
    if(player && player.__suppressPlayerClick && event.detail!==0) {event.preventDefault();event.stopImmediatePropagation();}
  },true);
  document.addEventListener('click',function(event) {
    if(event.isTrusted){
      if(root && canConfirmBili() && lastSourceToken && /(^|\.)bilibili\.com$/.test(location.hostname)) {
        var link=event.target.closest && event.target.closest('a[href]');
        if(link && /^https?:$/.test(link.protocol)) {
          var from=biliPage(location),to=biliPage(link);
          biliSelection=from && to && from!==to ? {from:from,to:to,source:lastSourceToken,deadline:performance.now()+biliSelectionTimeout} : null;
        }
      }
      cancelFollowMedia(false);
      cancelFollowSource();
      var srcRule=readSourceRule();
      if(root && srcRule && srcRule.controls && event.target && event.target.closest) {
        var opt=event.target.closest(srcRule.controls.optionSelector);
        if(opt && opt.closest(srcRule.controls.dialogSelector)) {
          emitNative({frameId:activeFrame,payload:{type:'PLAYER_SOURCE_MANUAL'}});
        }
      }
    }
    var option=optionFor(event.target);
    if(root && option && label(option) && !option.closest('[data-yk-player],[data-yk-frame-player]')) {
      var next={label:label(option),url:option.href || undefined};
      if(!currentEpisode() || episodeIdentity(next.label)!==episodeIdentity(currentEpisode().label)) {
        mediaContext.noteSelection(event.target);
        pendingEpisode=next;
        var pendingContext=mediaContext.read(null,{source:'pending-selection',ready:false});
        emitNative({frameId:activeFrame,payload:Object.assign({type:'MEDIA_CONTEXT'},pendingContext,{ready:false})});
      }
    }
    if(selected && event.target===selected && !fullscreen) { wake(); event.preventDefault(); event.stopImmediatePropagation(); }
  },true);
  if (window.visualViewport) { window.visualViewport.addEventListener('resize',refreshLayout); window.visualViewport.addEventListener('scroll',scan); }
  window.addEventListener('pagehide',function() {
    biliSelection=null;
    cancelFollowMedia();
    cancelFollowSource();
    clearPendingFullscreen();
    var presented=Boolean(selected || hosted || theaterVideo),previousMode=fullscreen || theaterVideo?'fullscreen':selected?'floating':hosted?'floating':'page';
    pauseAll();if(selected)restore(false,true);restoreTheater();restoreHosted();
    if(presented)send({type:'PLAYER_RELEASED',reason:'navigation',previousMode:previousMode});
  });
  document.addEventListener('visibilitychange',function(){if(document.hidden){cancelFollowMedia();cancelFollowSource();}});
  window.addEventListener('pageshow',function(event){if(event.persisted){mediaKey='';if(root)send({type:'PLAYER_DOCUMENT'});attach();scan();}});
  setInterval(function() { installCss(); attach(); policy(); scan(); recoverLibvioPlayer(); },500);
  installCss(); attach(); scan();
  if (root) send({type:'PLAYER_DOCUMENT'});
})(__SESSION_JSON__);
true;
`;
