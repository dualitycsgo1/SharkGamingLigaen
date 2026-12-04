// A periodic GPU atmosphere. No video seek seams; all clients share server time.
export function atmosphere(canvas){
 const gl=canvas.getContext('webgl',{alpha:true,premultipliedAlpha:false,antialias:false});if(!gl)return ()=>{};
 canvas.width=960;canvas.height=540;gl.viewport(0,0,canvas.width,canvas.height);
 const vert='attribute vec2 p;varying vec2 uv;void main(){uv=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
 const frag=`precision mediump float;varying vec2 uv;uniform float t;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
 float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}
 void main(){vec2 p=uv*vec2(5.4,3.2);vec2 drift=vec2(cos(t),sin(t))*.65;float n=fbm(p+drift+vec2(fbm(p*1.6-drift),fbm(p+4.+drift)));float wisps=pow(smoothstep(.3,.76,n),1.5);float floorFog=pow(1.-uv.y,2.4);float sideFog=smoothstep(.3,1.,uv.x)*.5;float smoke=wisps*(floorFog+sideFog)*.55;float ray1=pow(max(0.,1.-abs(uv.x-.89+(uv.y-.5)*.24+sin(t)*.04)*13.),5.);float ray2=pow(max(0.,1.-abs(uv.x-.75+(uv.y-.5)*.24+cos(t)*.025)*24.),3.);float rays=(ray1*.08+ray2*.04)*(0.65+0.35*n);float alpha=clamp(smoke+rays,0.,.32);vec3 col=mix(vec3(.12,.28,.8),vec3(.35,.9,1.),rays*8.+floorFog*.15);gl_FragColor=vec4(col,alpha);}`;
 function shader(type,source){const sh=gl.createShader(type);gl.shaderSource(sh,source);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error('Atmosphere shader');return sh;}
 try{const program=gl.createProgram();gl.attachShader(program,shader(gl.VERTEX_SHADER,vert));gl.attachShader(program,shader(gl.FRAGMENT_SHADER,frag));gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))return ()=>{};gl.useProgram(program);const buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,-1,1,1,-1,1,1]),gl.STATIC_DRAW);const p=gl.getAttribLocation(program,'p');gl.enableVertexAttribArray(p);gl.vertexAttribPointer(p,2,gl.FLOAT,false,0,0);const time=gl.getUniformLocation(program,'t');return now=>{gl.uniform1f(time,(now%40000)/40000*Math.PI*2);gl.drawArrays(gl.TRIANGLES,0,6);};}catch{return ()=>{};}
}
