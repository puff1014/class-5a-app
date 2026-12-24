import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import {EMPTY_GAME_PRIZE, formatGamePrize, gamePassed, GAME_COIN_LABELS, parseGamePrize} from '../lib/jg82-game.js';
import {getRewardGameHtml, getGameOption, getAnimationOption} from './jg82GameCatalog.js';

const messages = {
    configure: 'jg82-reward:configure',
    ready: 'jg82-reward:ready',
    started: 'jg82-reward:started',
    finish: 'jg82-reward:finish',
    saved: 'jg82-reward:saved',
};

function validOutcome(kind, outcome) {
    if (!outcome || typeof outcome !== 'object') return null;
    if (kind === 'coin' && Number.isInteger(outcome.coinsCollected)
        && outcome.coinsCollected >= 0 && outcome.coinsCollected <= 6) {
        return { coinsCollected: outcome.coinsCollected };
    }
    if (kind === 'brick' && typeof outcome.hit === 'boolean'
        && typeof outcome.timedOut === 'boolean'
        && Number.isInteger(outcome.flagBonus)
        && outcome.flagBonus >= 0 && outcome.flagBonus <= 2
        && (!outcome.timedOut || outcome.flagBonus === 0)) {
        return { hit: outcome.hit, timedOut: outcome.timedOut, flagBonus: outcome.flagBonus };
    }
    return null;
}

const actionStyle = { minHeight: 40, padding: '6px 15px', borderRadius: 9, fontSize: 16, fontWeight: 750, border: 0, cursor: 'pointer' };
const primaryStyle = { ...actionStyle, color: '#fff', background: '#23659e' };
const secondaryStyle = { ...actionStyle, color: '#203750', background: '#e9edf5' };

/**
 * One already-reserved JG82 challenge per mount. The iframe has an opaque
 * origin, no network access, and sees only game and reward details (never the
 * student's identity or credentials). Wallet changes belong to the backend.
 */
export default function Jg82RewardGame(props) {
    if (!props.award?.attemptId) return null;
    if (props.award.kind === 'animation') {
        return <RewardAnimation key={props.award.attemptId} {...props} />;
    }
    if (!['coin','brick'].includes(props.award.kind)) return null;
    return <RewardGameRun key={props.award.attemptId} {...props} />;
}

// Animation-only receipts are already settled when the all-green transition is
// committed, so playback never calls the wallet API. The same source is used
// for a teacher trial and the optional post-success celebration.
function RewardVideo({option,onEnded}) {
    const [failed,setFailed]=useState(false);
    if(!option||failed)return <div role="status" style={{padding:24,color:'#20354b'}}>影片無法播放，可直接返回。</div>;
    return <video aria-label={option.title} src={option.video} controls muted playsInline autoPlay
        onEnded={onEnded} onError={()=>setFailed(true)} preload="metadata"
        style={{width:'100%',height:'100%',flex:1,minHeight:0,objectFit:'contain',background:'#172134'}}/>;
}

function RewardAnimation({award,onDone,preview=false}) {
    const option=getAnimationOption(award.animation);
    const close=()=>onDone?.(award.attemptId);
    return <div role="dialog" aria-modal="true" aria-label={(option?.title||'正式動畫')+(preview?'教師試播':'')}
        onKeyDown={event=>{if(event.key==='Escape'){event.stopPropagation();close();}}}
        style={{position:'fixed',inset:0,zIndex:10020,display:'grid',placeItems:'center',background:'rgba(19,35,58,.66)',padding:8}}>
        <div style={{width:'min(95vw,1300px)',height:'min(90dvh,800px)',minHeight:0,display:'flex',
            flexDirection:'column',overflow:'hidden',borderRadius:16,background:'#f1f4fb'}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:6,padding:'9px 14px',background:'#fff'}}>
                <strong>{option?.title||'正式動畫'}｜{award.label||'作業全綠勾'}</strong>
                <span role="status">{preview?'試播不入帳':'完成作業 · 動畫不發放額外獎勵'}</span>
                <button type="button" onClick={close} style={primaryStyle}>{preview?'結束試播':'返回'}</button>
            </div>
            <RewardVideo option={option} onEnded={preview?undefined:close}/>
        </div>
    </div>;
}

function RewardGameRun({ award, onOutcome, onDone, preview = false }) {
    const frameRef = useRef(null);
    const currentRef = useRef({ award, onOutcome, onDone });
    const aliveRef = useRef(false);
    const startedRef = useRef(false);
    const completionRef = useRef(null);
    const savingRef = useRef(false);
    const closedRef = useRef(false);
    const closeTimer = useRef(null);
    const [phase, setPhase] = useState('ready');
    const [receipt, setReceipt] = useState(null);
    const [confirmExit, setConfirmExit] = useState(false);

    const post = useCallback(message => frameRef.current?.contentWindow?.postMessage(message, '*'), []);
    const configure = useCallback(() => {
        if (!startedRef.current && !closedRef.current && !completionRef.current) {
            const prize = parseGamePrize(currentRef.current.award.prize);
            if (prize) post({ type: messages.configure, playable: true, preview, prizeLabel: formatGamePrize(prize) });
        }
    }, [post, preview]);

    useLayoutEffect(() => {
        currentRef.current = { award, onOutcome, onDone };
    }, [award, onOutcome, onDone]);

    const close = useCallback(() => {
        if (!aliveRef.current || closedRef.current || savingRef.current) return;
        closedRef.current = true;
        clearTimeout(closeTimer.current);
        currentRef.current.onDone(currentRef.current.award.attemptId);
    }, []);

    const save = useCallback(async () => {
        const completed = completionRef.current;
        if (!aliveRef.current || closedRef.current || savingRef.current || !completed) return;
        if (completed.award.attemptId !== currentRef.current.award.attemptId) return;
        if (preview) {
            const passed = gamePassed(completed.award.kind, completed.outcome) === true;
            const prizeLabel = passed ? formatGamePrize(parseGamePrize(completed.award.prize)) : '';
            const result = { passed, prizeLabel, preview:true };
            setReceipt(result);
            post({ type: messages.saved, ...result });
            setPhase('saved');
            return;
        }
        savingRef.current = true;
        setConfirmExit(false);
        setPhase('saving');
        try {
            // Retry the exact same reservation and outcome, never replay.
            const response = await currentRef.current.onOutcome(completed.award, completed.outcome);
            if (!aliveRef.current || closedRef.current) return;
            const result = response?.gameReward;
            const expected = result?.passed ? parseGamePrize(completed.award.prize) : EMPTY_GAME_PRIZE;
            const counts = result && { gold: result.gold ?? 0, silver: result.silver ?? 0, bronze: result.bronze };
            if (result?.state !== 'settled'
                || typeof result.passed !== 'boolean'
                || !expected || Object.keys(GAME_COIN_LABELS).some(coin => counts[coin] !== expected[coin])
                || (result.attemptId != null && result.attemptId !== completed.award.attemptId)) {
                throw new Error('Unconfirmed game reward.');
            }
            const confirmed = { passed: result.passed, prizeLabel: formatGamePrize(counts), expired: result.reason === 'expired' };
            setReceipt(confirmed);
            post({ type: messages.saved, ...confirmed });
            setPhase('saved');
            // Selected animation plays only after a confirmed pass; it is
            // a presentation, never a second award or additional write.
            if (!confirmed.passed || !getAnimationOption(completed.award.animation)) {
                closeTimer.current = setTimeout(close, 2600);
            }
        } catch {
            if (aliveRef.current && !closedRef.current) setPhase('error');
        } finally {
            savingRef.current = false;
        }
    }, [close, post, preview]);

    useLayoutEffect(() => {
        aliveRef.current = true;
        const receive = event => {
            if (!frameRef.current || event.source !== frameRef.current.contentWindow || event.origin !== 'null') return;
            const message = event.data;
            if (!message || typeof message !== 'object' || closedRef.current) return;
            if (message.type === messages.ready) {
                configure();
                return;
            }
            if (message.type === messages.started && !startedRef.current && !completionRef.current) {
                startedRef.current = true;
                setPhase('playing');
                return;
            }
            if (message.type !== messages.finish || !startedRef.current || completionRef.current) return;
            const current = currentRef.current.award;
            const outcome = validOutcome(current.kind, message.outcome);
            if (!outcome) return;
            completionRef.current = { award: { ...current }, outcome };
            void save();
        };
        window.addEventListener('message', receive);
        return () => {
            aliveRef.current = false;
            clearTimeout(closeTimer.current);
            window.removeEventListener('message', receive);
        };
    }, [configure, save]);

    const title = getGameOption(award.variant)?.title || (award.kind === 'coin' ? '搶救金幣' : '跳磚塊');
    const document = getRewardGameHtml(award.kind,award.variant);
    const celebration = !preview && phase==='saved' && receipt?.passed ? getAnimationOption(award.animation) : null;
    const focusFrame = () => {
        frameRef.current?.focus({ preventScroll: true });
        configure();
    };

    return (
        <div role="dialog" aria-modal="true" aria-label={preview ? title + '教師試玩' : title}
            onKeyDown={event => {
                if (preview && event.key === 'Escape') {
                    event.stopPropagation();
                    close();
                }
            }}
            style={{ position: 'fixed', inset: 0, zIndex: 10020, display: 'grid', placeItems: 'center',
                background: 'rgba(19,35,58,.66)', overscrollBehavior: 'contain', padding: 8 }}>
            <div style={{ width: 'min(95vw,1500px)', height: 'min(94dvh,980px)', maxWidth: '100%', maxHeight: '100%',
                display: 'flex', flexDirection: 'column', position: 'relative', overflow: 'hidden', borderRadius: 18,
                background: '#f1f4fb', boxShadow: '0 16px 46px rgba(13,27,47,.48)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    flexWrap: 'wrap', gap: 5, padding: '6px 12px', background: '#fff', color: '#20354b' }}>
                    <strong style={{ fontSize: 'clamp(16px,2vw,22px)' }}>{award.label || (award.studentId ? award.studentId + ' 號' : '今日挑戰')}</strong>
                    <div role="status" aria-live="polite" style={{ fontSize: 16, fontWeight: 750 }}>
                        {preview ? (phase === 'saved' ? (receipt.passed ? (receipt.prizeLabel ? '通關示範：' + receipt.prizeLabel : '試玩通關') : '試玩未過關') : '試玩不發放獎勵')
                            : phase === 'saving' ? '結果同步中…' : phase === 'error' ? '結果尚未同步'
                            : phase === 'saved' ? (receipt?.passed ? (receipt.prizeLabel ? '已獲得 ' + receipt.prizeLabel : '已通關') : receipt?.expired ? '本次獎勵已逾時' : '本日挑戰已結束')
                                : '每日一次'}
                    </div>
                    {preview || phase === 'saved'
                        ? <button type="button" onClick={close} style={primaryStyle}>{preview ? '結束試玩' : '返回'}</button>
                        : phase !== 'saving' && phase !== 'error'
                            ? <button type="button" onClick={() => setConfirmExit(true)} style={secondaryStyle}>放棄本次</button>
                            : null}
                </div>
                {celebration ? <RewardVideo option={celebration} onEnded={close}/> :
                    <iframe ref={frameRef}
                        title={title}
                        srcDoc={document}
                        sandbox="allow-scripts"
                        allow="autoplay"
                        referrerPolicy="no-referrer"
                        onLoad={focusFrame}
                        style={{ display: 'block', width: '100%', flex: 1, minHeight: 0, border: 0, background: '#f1f4fb' }} />}
                {phase === 'saving' && (
                    <div style={{ position: 'absolute', bottom: 12, right: 12, background: '#fff5d2', color: '#20354b',
                        padding: '8px 12px', borderRadius: 8, fontWeight: 700, pointerEvents: 'none' }}>
                        正在確認結果…
                    </div>
                )}
                {phase === 'error' && (
                    <div role="alert" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center',
                        background: 'rgba(19,35,58,.5)', padding: 14 }}>
                        <div style={{ width: 'min(92%,420px)', borderRadius: 16, background: '#fff',
                            padding: 22, boxShadow: '0 8px 28px #26395e44', textAlign: 'center', color: '#182849' }}>
                            <h2 style={{ fontSize: 23, fontWeight: 800, margin: 0 }}>結果尚未同步</h2>
                            <p style={{ fontSize: 17, margin: '10px 0 18px' }}>重試只會儲存本次結果，不能重新挑戰。</p>
                            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                                <button type="button" onClick={save} style={primaryStyle}>重試儲存</button>
                                <button type="button" onClick={() => setConfirmExit(true)} style={secondaryStyle}>離開</button>
                            </div>
                        </div>
                    </div>
                )}
                {confirmExit && (
                    <div role="alertdialog" aria-modal="true" aria-label="確認離開遊戲"
                        style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', background: 'rgba(19,35,58,.64)', padding: 14 }}>
                        <div style={{ width: 'min(92%,420px)', borderRadius: 16, background: '#fff', padding: 22, textAlign: 'center', color: '#182849' }}>
                            <h2 style={{ fontSize: 23, fontWeight: 800, margin: 0 }}>確定離開本次挑戰？</h2>
                            <p style={{ fontSize: 17, margin: '10px 0 18px' }}>離開後今日不能重新挑戰。{phase === 'error' && '尚未確認入帳的結果也無法再從此畫面重試。'}</p>
                            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                                <button type="button" onClick={() => { setConfirmExit(false); focusFrame(); }} style={primaryStyle}>繼續</button>
                                <button type="button" onClick={close} style={secondaryStyle}>確認離開</button>
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
