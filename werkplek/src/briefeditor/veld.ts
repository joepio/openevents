import {Node, mergeAttributes} from '@tiptap/core';

/** An inline fill-in field: the text keeps the name, the server fills in the value. */
export const VeldNode = Node.create<{toon:(naam:string)=>string}>({
  name:'veld', group:'inline', inline:true, atom:true, selectable:true,
  addOptions(){ return {toon:naam=>naam}; },
  addAttributes(){
    return {naam:{default:'', parseHTML:el=>el.getAttribute('data-veld')||'', renderHTML:a=>({'data-veld':a.naam})}};
  },
  parseHTML(){ return [{tag:'span[data-veld]'}]; },
  renderHTML({node,HTMLAttributes}){
    return ['span', mergeAttributes({class:'veld-chip'},HTMLAttributes), this.options.toon(node.attrs.naam)];
  },
  // A view of its own, so a changed value or house style can update the label in place.
  addNodeView(){
    return ({node})=>{
      const dom=document.createElement('span');
      dom.className='veld-chip'; dom.dataset.veld=node.attrs.naam; dom.contentEditable='false';
      dom.textContent=this.options.toon(node.attrs.naam);
      return {dom,ignoreMutation:()=>true};
    };
  },
  renderText({node}){ return this.options.toon(node.attrs.naam); }
});
