// JG82 catalogue: the teacher-approved 11 game variants and 3 animations.
// URLs are only loaded by the rendered card/player; no history clips.
import legacyBrick from './jg82-reward-games/brick.html?raw';
import legacyCoin from './jg82-reward-games/coin.html?raw';
import flag1Thumb from './jg82-reward-games/flag1.webp?url';
import flag1Html from './jg82-reward-games/flag1.html?raw';
import flag2Thumb from './jg82-reward-games/flag2.webp?url';
import flag2Html from './jg82-reward-games/flag2.html?raw';
import flag3Thumb from './jg82-reward-games/flag3.webp?url';
import flag3Html from './jg82-reward-games/flag3.html?raw';
import flag4Thumb from './jg82-reward-games/flag4.webp?url';
import flag4Html from './jg82-reward-games/flag4.html?raw';
import flag5Thumb from './jg82-reward-games/flag5.webp?url';
import flag5Html from './jg82-reward-games/flag5.html?raw';
import flag6Thumb from './jg82-reward-games/flag6.webp?url';
import flag6Html from './jg82-reward-games/flag6.html?raw';
import flag7Thumb from './jg82-reward-games/flag7.webp?url';
import flag7Html from './jg82-reward-games/flag7.html?raw';
import coin1Thumb from './jg82-reward-games/coin1.webp?url';
import coin1Html from './jg82-reward-games/coin1.html?raw';
import coin2Thumb from './jg82-reward-games/coin2.webp?url';
import coin2Html from './jg82-reward-games/coin2.html?raw';
import coin3Thumb from './jg82-reward-games/coin3.webp?url';
import coin3Html from './jg82-reward-games/coin3.html?raw';
import coin4Thumb from './jg82-reward-games/coin4.webp?url';
import coin4Html from './jg82-reward-games/coin4.html?raw';
import vid1Thumb from './jg82-reward-games/vid1.webp?url';
import vid1Video from './jg82-reward-games/vid1.webm?url';
import vid2Thumb from './jg82-reward-games/vid2.webp?url';
import vid2Video from './jg82-reward-games/vid2.webm?url';
import vid3Thumb from './jg82-reward-games/vid3.webp?url';
import vid3Video from './jg82-reward-games/vid3.webm?url';

export const GAME_CATALOG=Object.freeze([
  Object.freeze({id:'flag1',kind:'brick',title:'原始旗杆',version:'第一版',thumb:flag1Thumb}),
  Object.freeze({id:'flag2',kind:'brick',title:'旗杆升高',version:'第二版',thumb:flag2Thumb}),
  Object.freeze({id:'flag3',kind:'brick',title:'升降台階',version:'第三版 · 暫訂',thumb:flag3Thumb}),
  Object.freeze({id:'flag4',kind:'brick',title:'浮動磚塊',version:'追加 A',thumb:flag4Thumb}),
  Object.freeze({id:'flag5',kind:'brick',title:'斷裂台階',version:'追加 B',thumb:flag5Thumb}),
  Object.freeze({id:'flag6',kind:'brick',title:'移動旗杆',version:'第四版 A',thumb:flag6Thumb}),
  Object.freeze({id:'flag7',kind:'brick',title:'下沉台階',version:'第四版 B',thumb:flag7Thumb}),
  Object.freeze({id:'coin1',kind:'coin',title:'固定金幣',version:'第一版',thumb:coin1Thumb}),
  Object.freeze({id:'coin2',kind:'coin',title:'浮動金幣',version:'第二版',thumb:coin2Thumb}),
  Object.freeze({id:'coin3',kind:'coin',title:'交錯升降',version:'新版 A',thumb:coin3Thumb}),
  Object.freeze({id:'coin4',kind:'coin',title:'閃現金幣',version:'新版 B',thumb:coin4Thumb}),
]);

export const ANIMATION_CATALOG=Object.freeze([
  Object.freeze({id:'vid1',kind:'animation',title:'當日加分',version:'原始動畫',thumb:vid1Thumb,video:vid1Video}),
  Object.freeze({id:'vid2',kind:'animation',title:'隔日加分',version:'原始動畫',thumb:vid2Thumb,video:vid2Video}),
  Object.freeze({id:'vid3',kind:'animation',title:'水獺「哇喔」',version:'原始動畫',thumb:vid3Thumb,video:vid3Video}),
]);

const GAME_DOCUMENTS=Object.freeze({
  flag1:flag1Html,
  flag2:flag2Html,
  flag3:flag3Html,
  flag4:flag4Html,
  flag5:flag5Html,
  flag6:flag6Html,
  flag7:flag7Html,
  coin1:coin1Html,
  coin2:coin2Html,
  coin3:coin3Html,
  coin4:coin4Html,
});

export function getGameOption(variant){
  return GAME_CATALOG.find(game=>game.id===variant);
}

export function getAnimationOption(id){
  return ANIMATION_CATALOG.find(animation=>animation.id===id);
}

// Existing receipts without a variant retain their originally reserved game.
// Invalid/mismatched new variants fail closed (never silently switch games).
export function getRewardGameHtml(kind,variant){
  if(variant===undefined||variant===null||variant==='') return kind==='brick'?legacyBrick:kind==='coin'?legacyCoin:null;
  const option=getGameOption(variant);
  return option?.kind===kind?GAME_DOCUMENTS[option.id]:null;
}
