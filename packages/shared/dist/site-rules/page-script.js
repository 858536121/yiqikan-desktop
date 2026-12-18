import { isSiteRuleVersion, validateSiteRuleRelease } from './schema';
export function createSiteRulePageScript(snapshot) {
    if (snapshot && (!['ios', 'android', 'extension'].includes(snapshot.platform) || !isSiteRuleVersion(snapshot.clientVersion)
        || !validateSiteRuleRelease(snapshot.release)))
        snapshot = null;
    // JSON is data inside pre-bundled source. Release Hermes does not retain
    // function source, so never stringify a function to make an injected script.
    const json = JSON.stringify(snapshot).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return SITE_RULE_PAGE_SCRIPT.replace('__SITE_RULE_SNAPSHOT_JSON__', () => json);
}
export const SITE_RULE_PAGE_SCRIPT = String.raw `
(function(snapshot) {
  if (window.__yiqikanSiteRules) return;
  var profile = null, events = [], disabled = false;
  function record(capability, status, reason) {
    var last = events[events.length - 1];
    if (last && last.capability === capability && last.status === status && last.reason === reason) { last.count = Math.min(last.count + 1, 1000000); return; }
    events.push({capability:capability,status:status,reason:reason,count:1});
    if (events.length > 32) events.shift();
  }
  function version(v) { return v.split('.').map(Number); }
  function compare(a,b) { a=version(a); b=version(b); for(var i=0;i<3;i++)if(a[i]!==b[i])return a[i]>b[i]?1:-1; return 0; }
  function matches(rule) {
    try {
      var u = new URL(location.href);
      var matchedHost=rule.match.hosts.indexOf(u.hostname)>=0 || (rule.match.numericHosts || []).some(function(p){
        var suffix='.'+p.suffix;
        if(u.hostname.indexOf(p.prefix)!==0 || u.hostname.slice(-suffix.length)!==suffix)return false;
        var digits=u.hostname.slice(p.prefix.length,-suffix.length);
        return digits.length>=p.minDigits && digits.length<=p.maxDigits && /^[0-9]+$/.test(digits);
      });
      return /^https?:$/.test(u.protocol) && matchedHost && rule.match.pathPrefixes.some(function(p){return u.pathname.indexOf(p)===0;});
    } catch (_) { return false; }
  }
  if (snapshot && snapshot.release.enabled && snapshot.release.expiresAt > Date.now()) {
    var rules = snapshot.release.rules.filter(function(r) {
      return r.platforms.indexOf(snapshot.platform)>=0 && compare(snapshot.clientVersion,r.clientVersions.min)>=0
        && compare(snapshot.clientVersion,r.clientVersions.max)<=0 && matches(r);
    }).sort(function(a,b){return b.priority-a.priority;});
    if (rules.length && (rules.length===1 || rules[0].priority!==rules[1].priority)) profile=rules[0];
    else if(rules.length)record('profile','abstain','ambiguous-profile');
  }
  function result(capability,status,reason,value) {
    record(capability,status,reason);
    return {status:status,reason:reason,value:value};
  }
  function canRead(capability) {
    if(disabled || !profile || !matches(profile) || !snapshot || snapshot.release.expiresAt<=Date.now())return false;
    return Boolean(profile.capabilities[capability]);
  }
  function resolved(capability,value) {
    return profile.mode==='active' ? result(capability,'applied','matched',value) : result(capability,'abstain','observe');
  }
  var playback = null, playbackSourceState = null;
  function own(value,key) {
    var d=value && typeof value==='object' && Object.getOwnPropertyDescriptor(value,key);
    return d && Object.prototype.hasOwnProperty.call(d,'value') ? d.value : undefined;
  }
  function playbackId(value,c) {
    return typeof value==='string' && value.indexOf(c.idPrefix)===0 && /^[A-Za-z0-9_-]{8,240}$/.test(value.slice(c.idPrefix.length));
  }
  if(profile && profile.capabilities.playbackPage) {
    window.addEventListener(profile.capabilities.playbackPage.event,function(event){
      if(!canRead('playbackPage'))return;
      var c=profile.capabilities.playbackPage,f=c.fields,value=event.detail;
      if(own(value,f.active)!==true){playback=null;return;}
      var id=own(value,f.id);if(!playbackId(id,c)){playback=null;return;}
      var name=own(value,f.title),episode=Number(own(value,f.episode));
      playback={id:id,title:typeof name==='string'?name.replace(/\s+/g,' ').trim().slice(0,300):undefined,
        episode:Number.isInteger(episode)&&episode>0&&episode<1000000?episode:null};
    });
  }
  if(profile && profile.capabilities.playbackSource && profile.capabilities.playbackSource.event) {
    window.addEventListener(profile.capabilities.playbackSource.event,function(event){
      if(!canRead('playbackSource'))return;
      var c=profile.capabilities.playbackSource,value=event.detail;
      if(c.activeField && own(value,c.activeField)===false){playbackSourceState=null;return;}
      var rawId=own(value,c.idField);
      if(typeof rawId==='string') {
        var cleanId=rawId.replace(/\s+/g,' ').trim().slice(0,120);
        if(cleanId)playbackSourceState={id:cleanId};
      }
    });
  }
  function playbackPage() {
    if(!canRead('playbackPage'))return {status:'unsupported'};
    try {
      var c=profile.capabilities.playbackPage,u=new URL(location.href);
      if(u.protocol!=='https:' || u.username || u.password)return result('playbackPage','abstain','unsafe-page');
      var privatePage=c.privatePathPrefixes.some(function(p){return u.pathname.indexOf(p)===0;});
      var id=privatePage?playback&&playback.id:u.pathname.indexOf(c.playerPathPrefix)===0?u.pathname.slice(c.playerPathPrefix.length):null;
      if(!playbackId(id,c))return resolved('playbackPage',{privatePage:privatePage});
      var state=playback&&playback.id===id?playback:null;
      var episode=state&&state.episode || Number(u.searchParams.get(c.episodeQuery));
      if(!Number.isInteger(episode)||episode<=0||episode>=1000000)episode=null;
      var route=new URL(c.playerPathPrefix+id,u.origin),identityUrl=route.href;
      if(episode)route.searchParams.set(c.episodeQuery,String(episode));
      var selectedLabel,episodeMetadata;
      // Only an opted-in site profile may replace its numeric fallback label
      // with selected DOM metadata. Ambiguous/oversized queries give no proof.
      if(c.selectedEpisode) {
        var labels=[],scanned=0,valid=true;
        for(var i=0;i<c.selectedEpisode.selectors.length;i++) {
          var nodes=document.querySelectorAll(c.selectedEpisode.selectors[i]);
          scanned+=nodes.length;if(scanned>32){valid=false;break;}
          for(var j=0;j<nodes.length;j++) {
            var label=String(nodes[j].textContent || '').slice(0,2000).replace(/\s+/g,' ').trim();
            if(label.length>c.selectedEpisode.maxChars){valid=false;break;}
            if(label && labels.indexOf(label)<0)labels.push(label);
          }
          if(!valid)break;
        }
        if(valid && labels.length<=1) {
          selectedLabel=labels[0];
          episodeMetadata={positionKey:episode?identityUrl+'|'+episode:undefined,
            selectionKey:selectedLabel?identityUrl+'|'+selectedLabel:undefined};
        }
      }
      return resolved('playbackPage',{privatePage:privatePage,shareUrl:privatePage?route.href:undefined,
        identityUrl:identityUrl,title:state&&state.title||undefined,
        episode:selectedLabel?{label:selectedLabel}:episode?{label:c.episodeLabel.prefix+episode+c.episodeLabel.suffix}:undefined,
        episodeMetadata:episodeMetadata});
    }catch(_){return result('playbackPage','abstain','invalid-metadata');}
  }
  function episodeDirectory() {
    if (!canRead('playbackPage') || snapshot.platform !== 'extension' || profile.mode !== 'active') return null;
    var c = profile.capabilities.playbackPage;
    if (!c.episodeDirectory) return null;
    var u = new URL(location.href);
    if (u.protocol !== 'https:' || u.username || u.password
      || c.privatePathPrefixes.some(function(p){return u.pathname.indexOf(p)===0;})
      || u.pathname.indexOf(c.playerPathPrefix)!==0
      || !playbackId(u.pathname.slice(c.playerPathPrefix.length),c)) return null;
    return Object.assign({},c.episodeDirectory);
  }
  function title() {
    if(!canRead('title'))return {status:'unsupported'};
    try {
      var c=profile.capabilities.title;
      for(var i=0;i<c.selectors.length;i++) {
        var n=document.querySelector(c.selectors[i]);
        var raw=n && ((c.attribute && n.getAttribute(c.attribute)) || n.textContent || '');
        var value=raw && String(raw).slice(0,2000).replace(/\s+/g,' ').trim().slice(0,c.maxChars);
        if(value)return resolved('title',value);
      }
      return result('title','abstain','no-match');
    }catch(_){disabled=true;return result('title','error','query-failed');}
  }
  function mediaCandidates() {
    if(!canRead('mediaCandidates'))return {status:'unsupported'};
    try {
      var c=profile.capabilities.mediaCandidates, nodes=[], scanned=0;
      for(var i=0;i<c.selectors.length;i++) {
        var found=document.querySelectorAll(c.selectors[i]);
        if(scanned+found.length>100)return result('mediaCandidates','abstain','candidate-limit');
        scanned+=found.length;
        for(var j=0;j<found.length;j++) {
          var n=found[j];
          if(!/^(VIDEO|BWP-VIDEO)$/.test(n.tagName) || nodes.indexOf(n)>=0 || !n.isConnected || c.excludeWithin.some(function(s){return Boolean(n.closest(s));}))continue;
          var r=n.getBoundingClientRect(), style=getComputedStyle(n);
          if(r.width>=100 && r.height>=60 && style.visibility!=='hidden' && style.display!=='none' && typeof n.play==='function' && typeof n.pause==='function')nodes.push(n);
        }
      }
      if(nodes.length!==1)return result('mediaCandidates','abstain',nodes.length?'ambiguous-candidate':'no-match');
      return resolved('mediaCandidates',nodes[0]);
    }catch(_){disabled=true;return result('mediaCandidates','error','query-failed');}
  }
  function isVisible(n,minW,minH) {
    if(!n || !n.isConnected)return false;
    var r=n.getBoundingClientRect(), style=getComputedStyle(n);
    return r.width>=minW && r.height>=minH && style.visibility!=='hidden' && style.display!=='none';
  }
  function adState(video) {
    if(!canRead('adState'))return {status:'unsupported'};
    try {
      var c=profile.capabilities.adState, inactive=c.inactiveSelectors || [], scanned=0, active=false;
      for(var i=0;i<c.visibleSelectors.length && !active;i++) {
        var found=document.querySelectorAll(c.visibleSelectors[i]);
        if(scanned+found.length>64)return result('adState','abstain','candidate-limit');
        scanned+=found.length;
        for(var j=0;j<found.length;j++) {
          var n=found[j];
          if(!isVisible(n,1,1))continue;
          if(inactive.some(function(s){return n.matches(s) || Boolean(n.closest(s));}))continue;
          active=true;break;
        }
      }
      if(active && typeof c.maxDurationSec==='number' && video && isFinite(video.duration) && video.duration>c.maxDurationSec)active=false;
      return resolved('adState',{active:active});
    }catch(_){disabled=true;return result('adState','error','query-failed');}
  }
  function episodeList() {
    if(!canRead('episodeList'))return {status:'unsupported'};
    try {
      var c=profile.capabilities.episodeList, containers=[], scannedContainers=0;
      for(var i=0;i<c.containerSelectors.length;i++) {
        var found=document.querySelectorAll(c.containerSelectors[i]);
        if(scannedContainers+found.length>32)return result('episodeList','abstain','candidate-limit');
        scannedContainers+=found.length;
        for(var j=0;j<found.length;j++) {
          var box=found[j];
          if(containers.indexOf(box)<0 && isVisible(box,1,1))containers.push(box);
        }
      }
      if(!containers.length)return result('episodeList','abstain','no-match');
      var items=[], scannedItems=0;
      for(var k=0;k<containers.length;k++) {
        for(var m=0;m<c.itemSelectors.length;m++) {
          var foundItems=containers[k].querySelectorAll(c.itemSelectors[m]);
          if(scannedItems+foundItems.length>400)return result('episodeList','abstain','candidate-limit');
          scannedItems+=foundItems.length;
          for(var p=0;p<foundItems.length;p++) {
            if(items.indexOf(foundItems[p])<0)items.push(foundItems[p]);
          }
        }
      }
      if(!items.length)return result('episodeList','abstain','no-match');
      return resolved('episodeList',{items:items,activeSelectors:c.activeSelectors.slice(),labelMode:c.labelMode,labelSelector:c.labelSelector,titleAttribute:c.titleAttribute,maxChars:c.maxChars});
    }catch(_){disabled=true;return result('episodeList','error','query-failed');}
  }
  function playerContainer(video) {
    if(!canRead('playerContainer'))return {status:'unsupported'};
    try {
      var c=profile.capabilities.playerContainer;
      for(var i=0;i<c.selectors.length;i++) {
        var s=c.selectors[i];
        var hit=(video && video.closest ? video.closest(s) : null) || document.querySelector(s);
        if(hit && isVisible(hit,100,60))return resolved('playerContainer',hit);
      }
      return result('playerContainer','abstain','no-match');
    }catch(_){disabled=true;return result('playerContainer','error','query-failed');}
  }
  function urlIdentity() {
    if(!canRead('urlIdentity'))return {status:'unsupported'};
    try {
      return resolved('urlIdentity',{stripQueryParams:profile.capabilities.urlIdentity.stripQueryParams.slice()});
    }catch(_){disabled=true;return result('urlIdentity','error','query-failed');}
  }
  function viewport() {
    if(!canRead('viewport'))return {status:'unsupported'};
    try {
      var c=profile.capabilities.viewport;
      return resolved('viewport',{minWidth:c.minWidth,allowZoom:c.allowZoom});
    }catch(_){disabled=true;return result('viewport','error','query-failed');}
  }
  function cleanSourceText(node,maxChars) {
    if(!node)return '';
    return String(node.textContent || '').slice(0,2000).replace(/\s+/g,' ').trim().slice(0,maxChars);
  }
  function playbackSource() {
    if(!canRead('playbackSource'))return {status:'unsupported'};
    try {
      var c=profile.capabilities.playbackSource, label='';
      var dialogs=document.querySelectorAll(c.dialogSelector);
      if(dialogs.length<=16) {
        var activeLabels=[];
        for(var d=0;d<dialogs.length;d++) {
          if(!isVisible(dialogs[d],1,1))continue;
          var opts=dialogs[d].querySelectorAll(c.optionSelector);
          if(opts.length>64)continue;
          for(var o=0;o<opts.length;o++) {
            if(!opts[o].matches(c.activeSelector) && !opts[o].querySelector(c.activeSelector))continue;
            var optLabel=cleanSourceText(c.optionLabelSelector?opts[o].querySelector(c.optionLabelSelector):opts[o],c.maxChars);
            if(optLabel && activeLabels.indexOf(optLabel)<0)activeLabels.push(optLabel);
          }
        }
        if(activeLabels.length===1)label=activeLabels[0];
      }
      if(!label) {
        var badges=document.querySelectorAll(c.badgeSelector);
        if(badges.length<=32) {
          var badgeLabels=[];
          for(var b=0;b<badges.length;b++) {
            if(!badges[b].isConnected)continue;
            if(c.badgeRequireSelector && !badges[b].querySelector(c.badgeRequireSelector))continue;
            var bLabel=cleanSourceText(c.badgeLabelSelector?badges[b].querySelector(c.badgeLabelSelector):badges[b],c.maxChars);
            if(bLabel && badgeLabels.indexOf(bLabel)<0)badgeLabels.push(bLabel);
          }
          if(badgeLabels.length===1)label=badgeLabels[0];
        }
      }
      var current=label?{id:playbackSourceState&&playbackSourceState.id||undefined,label:label}:undefined;
      var controls={
        badgeSelector:c.badgeSelector,badgeRequireSelector:c.badgeRequireSelector,badgeLabelSelector:c.badgeLabelSelector,
        openSelector:c.openSelector,openLabel:c.openLabel,dialogSelector:c.dialogSelector,
        optionSelector:c.optionSelector,optionLabelSelector:c.optionLabelSelector,
        activeSelector:c.activeSelector,closeSelector:c.closeSelector,maxChars:c.maxChars
      };
      return resolved('playbackSource',{current:current,controls:controls});
    }catch(_){disabled=true;return result('playbackSource','error','query-failed');}
  }
  // No setter or remote message listener: this snapshot is pinned to the page.
  window.__yiqikanSiteRules={playbackPage:playbackPage,episodeDirectory:episodeDirectory,title:title,mediaCandidates:mediaCandidates,
    adState:adState,episodeList:episodeList,playerContainer:playerContainer,urlIdentity:urlIdentity,viewport:viewport,playbackSource:playbackSource,diagnostics:function(){return {
    sequence:snapshot?snapshot.release.sequence:null,ruleId:profile?profile.id:null,ruleVersion:profile?profile.version:null,
    mode:profile?profile.mode:null,disabled:disabled,events:events.map(function(e){return Object.assign({},e);})
  };}};
})(__SITE_RULE_SNAPSHOT_JSON__);
`;
//# sourceMappingURL=page-script.js.map