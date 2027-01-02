// 足迹的沙庭。沙纹按水流绕过石头的样子算：石头越大，周围的纹路弯得越开。
// 整幅画在一段 WebGL 着色程序里逐点算出来，不支持时返回 null，由样式画简单的石头。
export const MOST=31;
const vertex='attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const fragment=`precision highp float;
uniform vec2 size;uniform float scale,rake,night;uniform int count;
uniform vec4 stones[${MOST}];uniform vec4 looks[${MOST}];uniform vec4 calm[3];
uniform vec3 sand,rockA,rockB,warm,moss;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float cloud(vec2 p){float s=0.,a=.5;for(int k=0;k<5;k++){s+=a*noise(p);p=p*2.03+vec2(17,9);a*=.5;}return s;}
void main(){
  vec2 p=vec2(gl_FragCoord.x,size.y*scale-gl_FragCoord.y)/scale;
  float line=p.y,shade=0.,cover=0.;vec2 slope=vec2(0,1);vec3 rock=vec3(0);
  for(int i=0;i<${MOST};i++){
    if(i>=count)break;
    vec4 s=stones[i],look=looks[i];if(s.z<.5)continue;
    vec2 o=p-s.xy,d=vec2(o.x,o.y*1.12);float R=s.z*1.18,R2=R*R,r2=dot(d,d),reach=s.z*4.4;
    if(r2>R2){
      float r=sqrt(r2),e=R2/r2*exp((R-r)/reach),k=-2./r2-1./(r*reach);
      line-=d.y*e;slope-=vec2(d.y*d.x*e*k,1.12*e*(1.+d.y*d.y*k));
    }else{line-=d.y;slope.y-=1.12;}
    vec2 w=o/s.z-vec2(.34,.36);shade=max(shade,.5*(1.-smoothstep(.72,1.32,sqrt(w.x*w.x+w.y*w.y*1.5))));
    if(abs(o.x)<s.z*1.2&&abs(o.y)<s.z*1.2){
      float c=cos(look.x),n=sin(look.x);vec2 q=vec2(o.x*c+o.y*n,(o.y*c-o.x*n)/s.w)/s.z;
      float a=atan(q.y,q.x),rr=length(q)/(1.+.05*sin(a*2.+look.y)+.035*sin(a*3.+look.y*2.1));
      if(rr<1.02){
        float z=sqrt(max(0.,1.-pow(rr,2.6)));vec2 f=o/s.z*pow(rr,1.1);
        float light=clamp(dot(vec3(f,z),vec3(-.48,-.62,.66)),0.,1.2),grit=(cloud(p*.1+look.y*9.)-.5)*.34+(hash(gl_FragCoord.xy)-.5)*.07;
        vec3 body=mix(mix(rockA,rockB,fract(look.y*7.13)),warm,look.z);
        float fuzz=cloud(p*.16+look.y*3.),grow=look.w*(1.-look.z)*smoothstep(.44,.66,cloud(o/s.z*1.5+look.y*5.)+(-f.x*.5-f.y)*.26);
        body=mix(body,moss*(.66+fuzz*.62),grow*.9);
        vec3 col=body*(.34+light*.86+grit*.8)+pow(clamp(dot(vec3(f,z),vec3(-.45,-.55,.7)),0.,1.),18.)*.16*(1.-grow);
        cover=clamp((1.01-rr)*s.z*1.4,0.,1.);rock=col;
      }
    }
  }
  float still=0.;
  for(int i=0;i<3;i++){vec4 b=calm[i];vec2 e=vec2(70,46);if(i!=1)e=vec2(70,26);
    float wave=sin(p.y*.011)*14.;vec2 near=smoothstep(b.xy-e,b.xy,p+vec2(0))*(1.-smoothstep(b.zw,b.zw+e,p+vec2(wave,0)));still=max(still,near.x*near.y);}
  float turn=6.28318/rake,wave=line*turn,keep=1.-.985*still;
  float l=1.-(1.+night*1.5)*.42*dot(slope*.5*cos(wave)*turn,vec2(.55,.95))*keep+(.5+.5*sin(wave)-.5)*.05*keep;
  l+=(hash(gl_FragCoord.xy+3.)-.5)*.055+(cloud(p*.004)-.5)*.1;
  float far=p.x/size.x*.6+p.y/size.y*.5;l*=mix(1.03-.13*smoothstep(.15,1.15,far),1.16-.5*smoothstep(.0,1.15,far),night);
  gl_FragColor=vec4(mix(sand*l*(1.-shade),rock,cover),1.);
}`;
export function sandIn(canvas){
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'low-power'});
  if(!gl)return null;
  const program=gl.createProgram();
  for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);gl.attachShader(program,s);}
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return null;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);gl.bindAttribLocation(program,0,'a');gl.vertexAttribPointer(gl.getAttribLocation(program,'a'),2,gl.FLOAT,false,0,0);
  const at=name=>gl.getUniformLocation(program,name);
  const draw=({width,height,scale,rake,night,stones,looks,calm,colors})=>{
    const w=Math.round(width*scale),h=Math.round(height*scale);
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
    gl.viewport(0,0,w,h);
    gl.uniform2f(at('size'),width,height);gl.uniform1f(at('scale'),scale);gl.uniform1f(at('rake'),rake);gl.uniform1f(at('night'),night);
    gl.uniform1i(at('count'),stones.length);
    if(stones.length){gl.uniform4fv(at('stones'),stones.flat());gl.uniform4fv(at('looks'),looks.flat());}
    gl.uniform4fv(at('calm'),calm.flat());
    for(const [name,value] of Object.entries(colors))gl.uniform3fv(at(name),value);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
  draw.free=()=>gl.getExtension('WEBGL_lose_context')?.loseContext();
  return draw;
}
