<script lang="ts">
  import type {Huisstijl} from './velden';
  let {huisstijl, maat=62}:{huisstijl:Huisstijl; maat?:number} = $props();
  const kleur=(k:'hoofd'|'accent'|'wit')=>k==='wit'?'#fff':huisstijl[k];
</script>

<svg width={maat} height={maat} viewBox="0 0 48 48" aria-hidden="true">
  {#each huisstijl.logo as v}
    {#if v.vorm==='cirkel'}<circle cx={v.x} cy={v.y} r={v.r} fill={kleur(v.kleur)}/>
    {:else}<polygon points={v.punten.map(p=>p.join(',')).join(' ')} fill={kleur(v.kleur)}/>{/if}
  {/each}
</svg>
<style>svg{flex:none}</style>
