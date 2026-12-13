<script lang="ts">
  import { t, type Key } from '../lib/i18n';
  import { settings, updateSettings } from '../lib/stores/settings';
  import { back } from '../lib/stores/router';
  import { categoryScore, roundMark } from '../lib/domain/scoring';
  import { CAT_TONE, CAT_ICON } from '../lib/domain/categories';
  import { CATEGORIES, type Category } from '../lib/db/types';
  import { DEFAULT_SETTINGS, type Rounding } from '../lib/domain/settings';
  import Icon from '../lib/ui/Icon.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';

  // Everything here edits the parameters of the fixed formula; the numbers on every screen
  // are computed with exactly these functions (categoryScore / roundMark).
  let total = $derived(CATEGORIES.reduce((a, c) => a + $settings.weights[c], 0));
  let sample = $state<Category>('behavior');
  let sw = $derived($settings.weights[sample]);
  let smp = $derived($settings.maxPenalties[sample]);
  let step = $derived(sw / Math.max(1, smp));
  const fmt2 = (x: number) => (Math.round(x * 100) / 100).toString();
  let rounding = $state<Rounding>($settings.rounding);

  const clampNum = (v: string, min: number, max: number, fallback: number) => {
    const n = Number(String(v).replace(',', '.'));
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };
  function setWeight(c: Category, v: string) {
    updateSettings({ weights: { ...$settings.weights, [c]: clampNum(v, 0, 20, $settings.weights[c]) } });
  }
  function setMax(c: Category, v: string) {
    updateSettings({ maxPenalties: { ...$settings.maxPenalties, [c]: Math.round(clampNum(v, 1, 100, $settings.maxPenalties[c])) } });
  }
  /** "Points per tap" is the same setting seen the other way round: maxPenalties = weight / step. */
  function setStep(c: Category, v: string) {
    const s = clampNum(v, 0.01, 20, 0);
    if (!s) return;
    updateSettings({ maxPenalties: { ...$settings.maxPenalties, [c]: Math.max(1, Math.round($settings.weights[c] / s)) } });
  }
  function setAtt(k: 'absent' | 'late' | 'justified', v: string) {
    updateSettings({ attendanceValues: { ...$settings.attendanceValues, [k]: clampNum(v, -5, 0, $settings.attendanceValues[k]) } });
  }
  function resetAll() {
    updateSettings({ weights: { ...DEFAULT_SETTINGS.weights }, maxPenalties: { ...DEFAULT_SETTINGS.maxPenalties },
      attendanceValues: { ...DEFAULT_SETTINGS.attendanceValues }, rounding: DEFAULT_SETTINGS.rounding });
    rounding = DEFAULT_SETTINGS.rounding;
  }
  const samples = [0, -1, -2, -5, 3];
</script>

<div class="page">
  <div class="page-title">
    <button class="icon-btn" onclick={() => back('settings')} aria-label={$t('common.back')}><Icon name="back" /></button>
    <h1>{$t('scoring.title')}</h1>
  </div>

  <section class="hero">
    <h2>{$t('scoring.howTitle')}</h2>
    <p>{$t('scoring.how1')}</p>
    <p>{$t('scoring.how2')}</p>
    <p class="formula num" dir="ltr">score = clamp(weight + net × weight ÷ maxPenalties, 0, weight)</p>
  </section>

  <section class="card group">
    <div class="sh"><h2>{$t('scoring.preview')}</h2></div>
    <div class="pick">
      {#each CATEGORIES as c (c)}
        <button class="chip-btn" class:on={sample === c} onclick={() => (sample = c)}>{$t(`cat.${c}` as Key)}</button>
      {/each}
    </div>
    <p class="expl">{$t('scoring.stepExplain', { w: sw, n: smp, step: fmt2(step) })}</p>
    <table class="tbl num">
      <thead><tr><th>{$t('scoring.net')}</th><th>{$t('scoring.calc')}</th><th>{$t('scoring.score')}</th></tr></thead>
      <tbody>
        {#each samples as n (n)}
          <tr>
            <td>{n > 0 ? '+' + n : n}</td>
            <td dir="ltr">{sw} {n < 0 ? '−' : '+'} {Math.abs(n)} × {fmt2(step)}</td>
            <td><strong>{fmt2(categoryScore(n, sw, smp))}</strong>/{sw}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section class="card group">
    <div class="sh">
      <h2>{$t('scoring.weights')}</h2>
      <span class="total num" class:bad={total !== 20}>{$t('scoring.total', { n: fmt2(total) })}</span>
    </div>
    {#if total !== 20}<p class="warn" role="alert">{$t('scoring.totalWarn', { n: fmt2(total) })}</p>{/if}
    {#each CATEGORIES as c (c)}
      <div class="catrow" style="--tile:var(--{CAT_TONE[c]}); --ink:var(--{CAT_TONE[c]}-ink)">
        <div class="cname"><span class="b"><Icon name={CAT_ICON[c]} size={18} /></span>{$t(`cat.${c}` as Key)}</div>
        <div class="fields">
          <label class="field"><span>{$t('scoring.weight')}</span>
            <input class="input num" type="number" inputmode="decimal" min="0" max="20" step="0.5" value={$settings.weights[c]} onchange={(e) => setWeight(c, e.currentTarget.value)} /></label>
          <label class="field"><span>{$t('scoring.maxPen')}</span>
            <input class="input num" type="number" inputmode="numeric" min="1" max="100" value={$settings.maxPenalties[c]} onchange={(e) => setMax(c, e.currentTarget.value)} /></label>
          <label class="field"><span>{$t('scoring.perTap')}</span>
            <input class="input num" type="number" inputmode="decimal" min="0.01" step="0.05" value={fmt2($settings.weights[c] / Math.max(1, $settings.maxPenalties[c]))} onchange={(e) => setStep(c, e.currentTarget.value)} /></label>
        </div>
      </div>
    {/each}
  </section>

  <section class="card group">
    <h2>{$t('scoring.attTitle')}</h2>
    <p class="hint">{$t('scoring.attHint')}</p>
    <div class="fields three">
      <label class="field"><span>{$t('att.absent')}</span><input class="input num" type="number" step="0.25" max="0" min="-5" value={$settings.attendanceValues.absent} onchange={(e) => setAtt('absent', e.currentTarget.value)} /></label>
      <label class="field"><span>{$t('att.late')}</span><input class="input num" type="number" step="0.25" max="0" min="-5" value={$settings.attendanceValues.late} onchange={(e) => setAtt('late', e.currentTarget.value)} /></label>
      <label class="field"><span>{$t('att.justified')}</span><input class="input num" type="number" step="0.25" max="0" min="-5" value={$settings.attendanceValues.justified} onchange={(e) => setAtt('justified', e.currentTarget.value)} /></label>
    </div>
  </section>

  <section class="card group">
    <h2>{$t('scoring.rounding')}</h2>
    <Segmented label={$t('scoring.rounding')} bind:value={rounding} onchange={(v) => updateSettings({ rounding: v })}
      options={[{ value: '0.1', label: '0.1' }, { value: '0.25', label: '0.25' }, { value: '0.5', label: '0.5' }, { value: 'none', label: $t('scoring.noRound') }]} />
    <p class="hint num">{$t('scoring.roundEx', { a: '17.26', b: fmt2(roundMark(17.26, rounding)) })}</p>
  </section>

  <button class="btn ghost reset" onclick={resetAll}>{$t('scoring.reset')}</button>
</div>

<style>
  .hero { background: var(--hero); color: var(--on-hero); border-radius: var(--r-lg); padding: 20px; display: flex; flex-direction: column; gap: 8px; margin-bottom: 14px; }
  .hero p { color: rgba(255,255,255,.8); font-size: .92rem; }
  .formula { background: rgba(255,255,255,.08); border-radius: 12px; padding: 10px 12px; font-family: ui-monospace, monospace; font-size: .8rem; color: #fff !important; white-space: normal; overflow-wrap: anywhere; line-height: 1.6; text-align: left; }
  .group { display: flex; flex-direction: column; gap: 12px; margin-bottom: 14px; }
  .sh { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .pick { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip-btn { box-shadow: none; background: var(--surface-2); flex: none; }
  .chip-btn.on { background: var(--accent); color: var(--on-accent); }
  .expl, .hint { color: var(--text-2); font-size: .9rem; }
  .tbl { width: 100%; border-collapse: collapse; font-size: .92rem; }
  .tbl th { text-align: start; color: var(--text-3); font-weight: 650; font-size: .8rem; padding: 6px 4px; }
  .tbl td { padding: 8px 4px; border-top: 1px solid var(--line); }
  .total { font-weight: 800; padding: 4px 12px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-strong); }
  .total.bad { background: color-mix(in srgb, var(--danger) 14%, transparent); color: var(--danger); }
  .warn { color: var(--danger); font-weight: 600; font-size: .9rem; }
  .catrow { background: var(--tile); border-radius: var(--r-md); padding: 12px; display: flex; flex-direction: column; gap: 10px; }
  .cname { display: flex; align-items: center; gap: 10px; font-weight: 700; }
  .b { width: 32px; height: 32px; border-radius: 50%; background: var(--ink); color: var(--on-strong); display: grid; place-items: center; }
  .fields { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
  .fields .input { min-width: 0; padding: 0 10px; }
  .fields .field > span { font-size: .75rem; }
  .reset { width: 100%; margin-top: 4px; }
</style>
