(function(){'use strict';
// Derive the site root from this script URL. It works with CSP base-uri 'none'
// and remains stable when history switches between / and /guide/.
const assetBase=typeof document!=='undefined'&&document.currentScript?.src?new URL('.',document.currentScript.src).href:null;
// Only use a catalog entry for its exact platform, version and installer.
function release(key,catalog=window.ALTSIP_RELEASES){
 const item=catalog?.[key];
 if(catalog?.schema!==1||!item||!(item.enabled===undefined||item.enabled===true))return null;
 const {version,sequence,architecture,bytes,sha256,url}=item;
 if(typeof version!=='string'||!/^\d+\.\d+\.\d+$/.test(version)||!Number.isSafeInteger(sequence)||sequence<1||
    !Number.isSafeInteger(bytes)||bytes<1||typeof sha256!=='string'||!/^[a-f0-9]{64}$/i.test(sha256))return null;
 const arch=key==='windows'?'x64':key==='macArm'?'arm64':key==='macIntel'?'x86_64':null;
 if(!arch||architecture!==arch)return null;
 const base='https://github.com/AlternixApps/AltSIP-Releases/releases/download/';
 const tag=version+'-build'+sequence;
 const expected=base+(key==='windows'?'windows-wpf-beta-'+version+'/AltSIP-Setup.exe':
  'macos-swift-beta-'+tag+'/AltSIP-Swift-'+tag+'-'+arch+'.dmg');
 return url===expected?expected:null;
}
function script(node,name){
 const file=name.split('?')[0];
 const hashes=document.querySelector('meta[name=asset-integrity]')?.content.split(' ')||[];
 const hash=hashes.find(pair=>pair.startsWith(file+':'));
 if(!hash)throw Error('Missing asset integrity for '+file);
 node.integrity=hash.split(':')[1];
 node.src=assetBase?new URL(name,assetBase).href:name;
}
window.AltSIPRoutes={release,script,assetBase,asset(relative){return assetBase?new URL(relative,assetBase).href:relative;},create(baseHref){
 const base=new URL('.',baseHref),root=base.pathname;
 return {
  path(page,search=''){if(!['home','guide'].includes(page))throw Error('Unknown page');return root+(page==='guide'?'guide/':'')+search;},
  read(location){const legacy=location.hash.slice(1);if(['home','guide'].includes(legacy))return legacy;return location.pathname===root+'guide/'||location.pathname===root+'guide/index.html'?'guide':'home';},
  canonical(location){const legacy=location.hash.slice(1);if(['home','guide'].includes(legacy))return this.path(legacy,location.search);if(location.pathname===root+'index.html')return this.path('home',location.search)+location.hash;if(location.pathname===root+'guide/index.html')return this.path('guide',location.search)+location.hash;return null;}
 };
}};
})();
