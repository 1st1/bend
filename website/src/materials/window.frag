#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
// Coordinates are top-left CSS pixels, independent of the drawing-buffer scale.
uniform sampler2D desktop;
uniform vec2 windowSize, bufferSize, uvOrigin, uvPerPoint;
uniform vec4 surface;
uniform float radius, control;

float transmittedOffset(vec3 n, float ior) {
  vec3 t = refract(vec3(0.,0.,-1.), n, 1. / ior);
  return mix(40.,16.,control) * length(t.xy) / max(.1, -t.z);
}
// The tab sits on frosted sidebar glass: fine bridge cables and rock detail
// have already been averaged away before the second surface refracts them.
vec3 desktopAt(vec2 p) { return texture2D(desktop, uvOrigin + p * uvPerPoint, 4.0*control).rgb; }
float slit(float x) { float a = max(.001,abs(x)); float s=sin(a)/a; return s*s; }
void main() {
  vec2 p = vec2(gl_FragCoord.x,bufferSize.y-gl_FragCoord.y)*windowSize/bufferSize;
  vec2 delta=p-surface.xy-surface.zw*.5, q=abs(delta)-surface.zw*.5+radius;
  // Continuous-corner cross-section. CSS clips the silhouette, once. Never
  // threshold the exterior here: that would introduce a second visible contour.
  vec2 c=max(q,0.);
  float exponent=mix(2.65,2.,control);
  float arc=pow(pow(c.x,exponent)+pow(c.y,exponent),1./exponent);
  float depth=radius-arc-min(max(q.x,q.y),0.);
  float bevel=mix(7.,3.,control);
  if(depth>=bevel || (control>.5 && depth<0.))discard;
  vec2 outward=arc>.001 ? normalize(pow(c,vec2(exponent-1.))) : (q.x>q.y?vec2(1,0):vec2(0,1));
  outward*=sign(delta);
  float slope=clamp(1.-depth/bevel,0.,.995);
  vec3 n=vec3(outward*slope,sqrt(1.-slope*slope));
  // Abbe dispersion: long and short wavelengths take slightly different paths.
  vec3 transmission=vec3(desktopAt(p-outward*transmittedOffset(n,1.50)).r,
                         desktopAt(p-outward*transmittedOffset(n,1.52)).g,
                         desktopAt(p-outward*transmittedOffset(n,1.55)).b);
  vec3 incident=desktopAt(p);
  float luma=dot(incident,vec3(.2126,.7152,.0722));
  vec3 backing=mix(vec3(.18),clamp(mix(vec3(luma),incident,2.8),0.,1.),.18);
  float fresnel=.042+.958*pow(1.-n.z,5.);
  vec3 environment=desktopAt(p+outward*(10.+22.*slope));
  vec3 light=normalize(vec3(-.56,-.75,.68));
  float glint=pow(max(dot(n,normalize(light+vec3(0,0,1))),0.),22.);
  // Finite-aperture diffraction approximation for a soft spectral glint;
  // RGB dispersion above is geometric refraction, not diffraction.
  float angle=(dot(n,light)-.9)*20.;
  vec3 diffraction=vec3(slit(angle*.85),slit(angle),slit(angle*1.18));
  // Composite only a LIGHT DIFFERENCE. A uniform sky has nothing to bend:
  // painting a second copy of the wallpaper here would produce a gold tube.
  vec3 change=(transmission-incident)*mix(.52,.12,control)
            +(environment-incident)*(.18*fresnel)
            +glint*.012+diffraction*.006*slope;
  change=clamp(change,-backing,1.-backing);
  // Find the smallest source-over alpha that can carry the signed RGB change.
  // On a flat backdrop both alpha and RGB tend to zero, even on compositors
  // that interpolate the last covered pixel with the transparent interior.
  vec3 weights=max(change/(1.-backing),-change/backing);
  float alpha=max(max(weights.r,weights.g),weights.b);
  float coverage=mix(1.,smoothstep(0.,1.,depth),control);
  gl_FragColor=vec4(backing*alpha+change,alpha)*smoothstep(0.,.85,slope)*coverage;
}
