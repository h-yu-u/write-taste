// Text-free woodcut illustration. The interactive markers are still the app's live SVG nodes.
function shape(r,variant=0){
  const p=Array.from({length:128},(_,i)=>{
    const a=i/128*Math.PI*2;
    const ripple=1+.045*Math.cos(a*2-.62)+.065*Math.sin(a*3+.9)+.032*Math.cos(a*5-.5)+.021*Math.sin(a*8+.3)+.008*Math.sin(a*15+r*.04);
    const d=r*ripple+.45*Math.sin(a*19+variant*.76)+.55*Math.sin(a*11+variant*.23);
    const driftX=-7+10*Math.pow(r/187,1.5),driftY=8-11*r/187;
    return [210+driftX+Math.cos(a)*d,185+driftY+Math.sin(a)*d*.887];
  });
  return 'M'+p.map(([x,y])=>x.toFixed(1)+','+y.toFixed(1)).join('L')+'Z';
}
export function paperRings(){
  const edge=shape(181.4),ink=Array.from({length:67},(_,i)=>{
    const r=8+i*2.64+Math.sin(i*1.8)*.55, major=i%9===0;
    return '<path d="'+shape(r,i)+'" class="'+(major?'ring-ink ring-major':'ring-ink')+'" opacity="'+(major?.58:.19+.13*(1+Math.cos(i*.68))/2).toFixed(2)+'"/>';
  }).join('');
  const rand=i=>{const s=Math.sin(i*419.271+17.23)*48271.862;return s-Math.floor(s)};
  const grain=Array.from({length:260},(_,i)=>{
    const x=20+rand(i*5)*380,y=15+rand(i*5+1)*340;
    const dx=.4+rand(i*5+2)*1.8,dy=.1+rand(i*5+3)*.8;
    return '<path class="ring-grain" d="M'+x.toFixed(1)+','+y.toFixed(1)+'l'+dx.toFixed(1)+','+dy.toFixed(1)+'" opacity="'+(.13+rand(i*5+4)*.34).toFixed(2)+'"/>';
  }).join('');
  return `<defs>
    <radialGradient id="wt-ring-wash" cx="45%" cy="53%" r="63%">
      <stop offset="0%" class="ring-center"/>
      <stop offset="46%" class="ring-mid"/>
      <stop offset="84%" class="ring-edge"/>
      <stop offset="100%" class="ring-end"/>
    </radialGradient>
    <filter id="wt-ring-fibre" x="-5%" y="-5%" width="110%" height="110%">
      <feTurbulence type="fractalNoise" baseFrequency=".12" numOctaves="3" seed="12" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="6"/>
    </filter>
    <clipPath id="wt-ring-clip"><path d="${edge}"/></clipPath>
  </defs>
  <g class="paper-rings" aria-hidden="true" pointer-events="none">
    <path d="${edge}" fill="url(#wt-ring-wash)" filter="url(#wt-ring-fibre)"/>
    <g clip-path="url(#wt-ring-clip)">${ink}${grain}</g>
  </g>`;
}
