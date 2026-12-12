import { useEffect, useState } from 'react';
export const DEFAULT_ALERTS = { on: true, leadSec: 45, vibrate: true };
const KEY = 'bbcoach:alerts';
function load() {
    try {
        return { ...DEFAULT_ALERTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
    }
    catch {
        return DEFAULT_ALERTS;
    }
}
export function useAlertPrefs() {
    const [prefs, setPrefs] = useState(load);
    const save = (p) => {
        setPrefs(p);
        try {
            localStorage.setItem(KEY, JSON.stringify(p));
        }
        catch {
            /* private mode: keep in memory */
        }
    };
    return [prefs, save];
}
let ctx = null;
/**
 * Phones only allow audio after a tap. Call this from any tap handler (we also hook every tap on the page)
 * so the sounds can later play on their own from the clock.
 */
export function unlockAudio() {
    try {
        // iOS 17+: play through the speaker even when the ring/silent switch is on silent.
        const as = navigator.audioSession;
        if (as && as.type !== 'playback')
            as.type = 'playback';
        if (!ctx) {
            const AC = window.AudioContext ?? window.webkitAudioContext;
            if (!AC)
                return;
            ctx = new AC();
        }
        if (ctx.state !== 'running')
            void ctx.resume();
        // A silent blip fully unlocks older iOS Safari.
        const b = ctx.createBuffer(1, 1, 22050);
        const s = ctx.createBufferSource();
        s.buffer = b;
        s.connect(ctx.destination);
        s.start(0);
    }
    catch {
        /* no audio on this device */
    }
}
export function installAudioUnlock() {
    const h = () => unlockAudio();
    window.addEventListener('pointerdown', h, { capture: true, passive: true });
    window.addEventListener('keydown', h, { capture: true });
}
function tone(freq, start, dur, type, vol) {
    if (!ctx)
        return;
    const t0 = ctx.currentTime + start;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.015);
    g.gain.setValueAtTime(vol, t0 + dur - 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t0);
    o.stop(t0 + dur + 0.02);
}
/** "Get the subs ready": two medium ding-dings. */
export function playWarn(vibrate) {
    if (ctx) {
        if (ctx.state !== 'running')
            void ctx.resume();
        for (const at of [0, 0.7]) {
            tone(784, at, 0.18, 'triangle', 0.6);
            tone(988, at + 0.2, 0.28, 'triangle', 0.6);
        }
    }
    if (vibrate)
        navigator.vibrate?.([200, 150, 200]);
}
/** "Sub now": a loud rising horn, three times. */
export function playNow(vibrate) {
    if (ctx) {
        if (ctx.state !== 'running')
            void ctx.resume();
        for (const at of [0, 0.75, 1.5]) {
            tone(523, at, 0.16, 'square', 0.35);
            tone(659, at + 0.16, 0.16, 'square', 0.35);
            tone(1047, at + 0.32, 0.36, 'square', 0.4);
        }
    }
    if (vibrate)
        navigator.vibrate?.([500, 150, 500, 150, 500]);
}
/** Keep the screen on while the clock runs: a locked phone can't play the alerts. */
export function useWakeLock(active) {
    useEffect(() => {
        if (!active)
            return;
        const wl = navigator.wakeLock;
        if (!wl)
            return;
        let lock = null;
        let dead = false;
        const get = () => {
            if (document.visibilityState !== 'visible')
                return;
            wl.request('screen')
                .then((l) => {
                if (dead)
                    void l.release();
                else
                    lock = l;
            })
                .catch(() => { });
        };
        get();
        document.addEventListener('visibilitychange', get);
        return () => {
            dead = true;
            document.removeEventListener('visibilitychange', get);
            void lock?.release();
        };
    }, [active]);
}
