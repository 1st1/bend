import fragment from "./window.frag?raw";

// One texture and triangle shared by all scissored draws. The centre of the window
// stays transparent over the CSS material and live page content stays in DOM.
export function createWindowGL(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
) {
  let gl: WebGLRenderingContext | null;
  try {
    gl = canvas.getContext("webgl", {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      powerPreference: "low-power",
    });
  } catch {
    return null;
  }
  if (!gl) return null;
  const program = gl.createProgram(),
    buffer = gl.createBuffer(),
    texture = gl.createTexture();
  const dispose = (releaseContext = false) => {
    gl.deleteBuffer(buffer);
    gl.deleteTexture(texture);
    gl.deleteProgram(program);
    if (releaseContext) gl.getExtension("WEBGL_lose_context")?.loseContext();
  };
  const attach = (type: number, source: string) => {
    const shader = gl.createShader(type);
    if (!shader || !program) return false;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
    return true;
  };
  try {
    if (
      !program ||
      !buffer ||
      !texture ||
      !attach(
        gl.VERTEX_SHADER,
        "attribute vec2 point; void main(){gl_Position=vec4(point,0.,1.);}",
      ) ||
      !attach(gl.FRAGMENT_SHADER, fragment)
    ) {
      dispose();
      return null;
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      dispose();
      return null;
    }
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    const point = gl.getAttribLocation(program, "point");
    gl.enableVertexAttribArray(point);
    gl.vertexAttribPointer(point, 2, gl.FLOAT, false, 0, 0);
    // Power-of-two dimensions allow WebGL 1 to prefilter the desktop once.
    // UVs use the original photo's aspect ratio, not the texture's dimensions.
    const thumb = document.createElement("canvas");
    const powerOfTwo = (n: number) =>
      2 ** Math.round(Math.log2(Math.min(1024, Math.max(1, n))));
    thumb.width = powerOfTwo(image.naturalWidth);
    thumb.height = powerOfTwo(
      (thumb.width * image.naturalHeight) / image.naturalWidth,
    );
    const ctx = thumb.getContext("2d");
    if (!ctx) {
      dispose();
      return null;
    }
    ctx.drawImage(image, 0, 0, thumb.width, thumb.height);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const param of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, param, gl.CLAMP_TO_EDGE);
    for (const param of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, param, gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, thumb);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    const uniform = (key: string) => gl.getUniformLocation(program, key);
    const win = uniform("windowSize"),
      buf = uniform("bufferSize"),
      origin = uniform("uvOrigin"),
      unit = uniform("uvPerPoint"),
      r = uniform("radius"),
      shape = uniform("surface"),
      kind = uniform("control");
    return {
      dispose,
      paint(
        stage: DOMRect,
        rect: DOMRect,
        radius: number,
        tabRadius: number,
        tab?: DOMRect,
        clip?: DOMRect,
      ) {
        const width = rect.width,
          height = rect.height;
        const scale = Math.min(
          devicePixelRatio,
          1.5,
          Math.sqrt(1_500_000 / (width * height)),
        );
        const w = Math.max(1, Math.round(width * scale)),
          h = Math.max(1, Math.round(height * scale));
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        const cover = Math.max(
            stage.width / image.naturalWidth,
            stage.height / image.naturalHeight,
          ),
          sw = image.naturalWidth * cover,
          sh = image.naturalHeight * cover;
        gl.viewport(0, 0, w, h);
        gl.uniform2f(win, width, height);
        gl.uniform2f(buf, w, h);
        gl.uniform1f(r, radius);
        gl.uniform4f(shape, 0, 0, width, height);
        gl.uniform1f(kind, 0);
        gl.uniform2f(
          origin,
          (rect.left - stage.left - (stage.width - sw) * 0.58) / sw,
          (rect.top - stage.top - stage.height + sh) / sh,
        );
        gl.uniform2f(unit, 1 / sw, 1 / sh);
        gl.disable(gl.SCISSOR_TEST);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.SCISSOR_TEST);
        const cap = Math.min(Math.ceil(radius * scale) + 1, Math.floor(h / 2)),
          side = Math.min(Math.ceil(13 * scale) + 1, Math.floor(w / 2));
        for (const [x, y, dx, dy] of [
          [0, 0, w, cap],
          [0, h - cap, w, cap],
          [0, cap, side, h - 2 * cap],
          [w - side, cap, side, h - 2 * cap],
        ]) {
          gl.scissor(x, y, dx, dy);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
        if (tab && clip) {
          const x = Math.max(tab.left, clip.left, rect.left),
            y = Math.max(tab.top, clip.top, rect.top),
            endX = Math.min(tab.right, clip.right, rect.right),
            endY = Math.min(tab.bottom, clip.bottom, rect.bottom);
          if (endX <= x || endY <= y) return;
          const sx = w / width,
            sy = h / height;
          gl.uniform4f(
            shape,
            tab.x - rect.x,
            tab.y - rect.y,
            tab.width,
            tab.height,
          );
          gl.uniform1f(kind, 1);
          gl.uniform1f(r, Math.min(tabRadius, tab.height / 2, tab.width / 2));
          gl.scissor(
            Math.floor((x - rect.x) * sx),
            Math.floor((rect.bottom - endY) * sy),
            Math.ceil((endX - x) * sx),
            Math.ceil((endY - y) * sy),
          );
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }
      },
    };
  } catch {
    dispose();
    return null;
  }
}
