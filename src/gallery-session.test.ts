import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyMove, initialState } from './engine';
import { asVisual } from './visual';
import { TEMPLATES } from './templates';
import type { GalleryEntry } from './gallery-format';
import { challengeProgress, decodePosition, encodePosition, loadSession, otherGame, positionUrl, savedGame, saveSession, type SavedSession } from './gallery-session';

const entry: GalleryEntry = {id:'chess',revision:1,title:'国际象棋',summary:'',author:'棋友',tags:[],publishedAt:'2026-10-12',instructions:'走子'};
const project = TEMPLATES[0];
const initial = initialState(project);
const next = await applyMove(project, initial, {from:{row:6,col:4},to:{row:4,col:4}});
const third = await applyMove(project, next, {from:{row:1,col:4},to:{row:3,col:4}});
const game: SavedSession = {id:'g1',frames:[initial,next,third],cursor:1,options:{mode:'human',humanSide:'white',difficulty:'easy'},paused:true};

describe('gallery sessions', () => {
  beforeEach(() => {
    const memory = new Map<string,string>();
    vi.stubGlobal('localStorage', {getItem:(k:string) => memory.get(k) ?? null, setItem:(k:string,v:string) => memory.set(k,v)});
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  it('resumes the full timeline including redo, bot state and chess repetition data', () => {
    expect(savedGame(entry)).toBeNull();
    saveSession(entry,game);
    expect(loadSession(entry,project)).toEqual(game);
    expect(savedGame(entry)).toEqual({steps:1});
    expect(savedGame({...entry,revision:2})).toBeNull();
  });
  it('shares repetition history across a long game and restores each exact window',()=>{
    const p=asVisual(project);
    const initial=initialState(p);
    const keys=Array.from({length:250},(_,i)=>'a'.repeat(115)+i);
    const frames=keys.map((_,i)=>({
      ...initial,history:Array.from({length:i},()=>next.history[0]),
      data:{...initial.data,visual:{...initial.data.visual as object,positions:keys.slice(Math.max(0,i-144),i+1)}}
    }));
    const session={...game,frames,cursor:211};
    saveSession(entry,session);
    const restored=loadSession(entry,p);
    expect(restored.cursor).toBe(211);
    for (const index of [0,110,211,249]) expect(restored.frames[index].data).toEqual(frames[index].data);
  });
  it('keeps the previous game independent of subsequent auto-saves', () => {
    saveSession(entry,game);
    saveSession(entry,{...game,id:'g2',cursor:0});
    saveSession(entry,{...game,id:'g2',cursor:2});
    expect(otherGame(entry,'g2')).toEqual('g1');
    expect(loadSession(entry,project,'g1')).toEqual(game);
    expect(loadSession(entry,project).cursor).toBe(2);
  });
  it('gracefully handles corrupt local records', () => {
    vi.stubGlobal('localStorage', {getItem:()=>'{bad'});
    expect(savedGame(entry)).toBeNull();
    expect(() => loadSession(entry,project)).toThrow();
  });
  it('round-trips script status via a compressed Pages URL without exposing search params', async () => {
    const snapshot = {...next,data:{cards:['第一张','第二张'],seed:537,turnPhase:'select'}};
    const url = await positionUrl('https://example.org/studio/?room=old#/gallery',entry,snapshot,3);
    expect(url).toMatch(/^https:\/\/example.org\/studio\/#\/gallery\/chess\/v1\?play=[\w-]+$/);
    const token = url.split('play=')[1];
    expect(await decodePosition(entry,project,token)).toEqual({state:snapshot,limit:3});
  });
  it('rejects invalid links, mismatched versions, board positions and malformed challenges', async () => {
    expect(() => encodePosition(entry,next,0)).toThrow();
    expect(() => encodePosition(entry,next,2.5)).toThrow();
    expect(() => encodePosition(entry,{...next,winner:'white'},1)).toThrow();
    await expect(decodePosition(entry,project,'z1234#')).rejects.toThrow();
    await expect(decodePosition(entry,project,'p' + 'x'.repeat(351000))).rejects.toThrow();
    await expect(decodePosition(entry,project,encodePosition({...entry,revision:2},next))).rejects.toThrow();
    await expect(decodePosition(entry,project,encodePosition(entry,{...next,pieces:initial.pieces}))).rejects.toThrow();
    await expect(decodePosition(entry,project,encodePosition(entry,{...next,data:JSON.parse('{"__proto__":1}')}))).rejects.toThrow();
    expect(await decodePosition(entry,project,encodePosition(entry,next))).toEqual({state:next});
  });
  it('counts only the challenged player’s actions from the shared position and handles the final move', () => {
    expect(challengeProgress(initial,third,2)).toEqual({used:1,passed:false,done:false});
    expect(challengeProgress(next,third,1)).toEqual({used:1,passed:false,done:true});
    expect(challengeProgress(next,{...third,winner:'black'},1)).toEqual({used:1,passed:true,done:true});
    expect(challengeProgress(next,{...third,winner:'draw'},2).passed).toBe(false);
  });
});
