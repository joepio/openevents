<script lang="ts">
  import {datum, type LijstProps} from './types';
  let {lijst, totaal, me, naam, kort, nu}: LijstProps = $props();
</script>

<p aria-live="polite">{lijst.length} van {totaal} open taken</p>
{#if lijst.length}
<div class="scroll">
<table aria-label="Werkvoorraad">
  <thead><tr><th><input type="checkbox" id="alles" aria-label="Alles kiezen"></th><th>Taak en zaak</th><th>Behandelaar</th><th>Prioriteit</th><th>Deadline</th><th>Toewijzen</th></tr></thead>
  <tbody>
    {#each lijst as t (t._meta.subject)}
      <tr data-zaak={t.zaak} data-taak={t._meta.subject} class="klik">
        <td><input type="checkbox" class="kies" aria-label={'Kies ' + (t.titel || t.naam)}></td>
        <td>
          <small>{t.module} · {kort(t.zaak)}</small>
          <a href={'#zaak/'+encodeURIComponent(t.zaak)}>{t.titel || t.naam}</a>
          {#if t.toelichting}<div class="muted">{t.toelichting}</div>{/if}
        </td>
        <td>{t.behandelaar ? (t.behandelaar===me.id?'ik':naam(t.behandelaar)) : t.team || 'Vrij'}</td>
        <td>{t.prioriteit || 'normaal'}</td>
        <td>{#if t.deadline}<span class:laat={t.deadline<nu} class="badge">{t.deadline<nu?'Te laat · ':''}{datum(t.deadline)}</span>{:else}Geen{/if}</td>
        <td>
          {#if !t.behandelaar}<button class="knop klein" data-doe="opgepakt">Oppakken</button>
          {:else if t.behandelaar===me.id}<button class="knop klein" data-doe="teruggegeven">Teruggeven</button>{/if}
        </td>
      </tr>
    {/each}
  </tbody>
</table>
</div>
{/if}
<style>
  .scroll {overflow:auto}
  small {display:block; color:#435665}
  a {font-weight:650; color:#154273; text-underline-offset:.2em}
  td {padding-block:1rem}
  tr:focus-within {background:#edf5fc}
</style>
