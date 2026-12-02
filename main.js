'use strict';

let gl;                         // The webgl context.
let surface;                    // A surface model
let lightSphere;                // A small sphere that shows where the point light is
let shProgram;                  // A shader program
let spaceball;                  // A SimpleRotator object that lets the user rotate the view by mouse.

let point = { u: 0, v: 0 };     // The point of scaling in the (u, v) space of a patch
let scale = 1;                  // Scale factor of the texture coordinates
const STEP = Math.PI / 36;      // The point moves by 5 degrees per key press


// Constructor
function ShaderProgram(name, program) {

    this.name = name;
    this.prog = program;

    // Location of the attribute variable in the shader program.
    this.iAttribVertex = -1;
    // Location of the attribute variable with the vertex normal.
    this.iAttribNormal = -1;
    // Location of the attribute variable with the vertex tangent.
    this.iAttribTangent = -1;
    // Location of the texture coordinate attribute variable.
    this.iAttribTexCoords = -1;
    // Location of the uniform matrix representing the combined transformation.
    this.iModelViewProjectionMatrix = -1;
    // Location of the uniform ModelView matrix (lighting is calculated in view coordinates).
    this.iModelViewMatrix = -1;
    // Location of the uniform with the light position in view coordinates.
    this.iLightPosition = -1;
    // Locations of the samplers: TMU0 - diffuse, TMU1 - specular, TMU2 - normal texture
    this.iTMU0 = -1;
    this.iTMU1 = -1;
    this.iTMU2 = -1;
    // Locations of the uniforms with the point of scaling and the scale factor.
    this.iScalePoint = -1;
    this.iScale = -1;
    // Location of the uniform that is true while the light source sphere is drawn.
    this.iLightSource = -1;

    this.Use = function() {
        gl.useProgram(this.prog);
    }
}


/* Draws a colored cube, along with a set of coordinate axes.
 * (Note that the use of the above drawPrimitive function is not an efficient
 * way to draw with WebGL.  Here, the geometry is so simple that it doesn't matter.)
 */
function draw() { 
    gl.clearColor(0,0,0,1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    
    /* Set the values of the projection transformation */
    let projection = m4.perspective(Math.PI/6, 1, 7, 13);     // wide enough for the light source to stay in view
    
    /* Get the view matrix from the SimpleRotator object.*/
    let modelView = spaceball.getViewMatrix();

    let rotateToPointZero = m4.axisRotation([0.707,0.707,0], 0.7);
    let translateToPointZero = m4.translation(0,0,-10);

    let matAccum0 = m4.multiply(rotateToPointZero, modelView );
    let matAccum1 = m4.multiply(translateToPointZero, matAccum0 );
        
    /* Multiply the projection matrix times the modelview matrix to give the
       combined transformation matrix, and send that to the shader program. */
    let modelViewProjection = m4.multiply(projection, matAccum1 );

    gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, matAccum1 );
    gl.uniformMatrix4fv(shProgram.iModelViewProjectionMatrix, false, modelViewProjection );

    /* The point light moves along a circle around the surface (radius 2.2 at z = 1, it never
       touches the surface). Its position is multiplied by the same ModelView matrix
       to get it in view coordinates. */
    let angle = performance.now() / 1000;
    let lightPosition = [2.2 * Math.cos(angle), 2.2 * Math.sin(angle), 1];
    gl.uniform3fv(shProgram.iLightPosition, m4.transformPoint(matAccum1, lightPosition) );

    gl.uniform1i(shProgram.iTMU0, 0);
    gl.uniform1i(shProgram.iTMU1, 1);
    gl.uniform1i(shProgram.iTMU2, 2);

    // The point (u, v) in texture coordinates: s = (u + pi/2) / pi, t = (v + pi/2) / pi
    let s0 = (point.u + Math.PI / 2) / Math.PI;
    let t0 = (point.v + Math.PI / 2) / Math.PI;
    gl.uniform2fv(shProgram.iScalePoint, [s0, t0]);
    gl.uniform1f(shProgram.iScale, scale);

    gl.uniform1i(shProgram.iLightSource, 0);
    surface.Draw();

    // The light source: a small white sphere moved to lightPosition (the checkbox can hide it)
    if (document.getElementById("showLight").checked) {
        let matLight = m4.multiply(matAccum1, m4.translation(...lightPosition));
        gl.uniformMatrix4fv(shProgram.iModelViewMatrix, false, matLight );
        gl.uniformMatrix4fv(shProgram.iModelViewProjectionMatrix, false, m4.multiply(projection, matLight) );
        gl.uniform1i(shProgram.iLightSource, 1);
        lightSphere.Draw();
    }
}


// Redraws every frame, so the light keeps moving
function animate() {
    draw();
    requestAnimationFrame(animate);
}


// Rebuilds the surface with the granularity set by the sliders
function UpdateSurface() {
    let uSteps = +document.getElementById("uSteps").value;
    let vSteps = +document.getElementById("vSteps").value;
    document.getElementById("uStepsValue").textContent = uSteps;
    document.getElementById("vStepsValue").textContent = vSteps;

    surface.BufferData(CreateSurfaceData(uSteps, vSteps));
}


// Reads the scale factor from the slider
function UpdateScale() {
    scale = +document.getElementById("scale").value;
    document.getElementById("scaleValue").textContent = scale.toFixed(2);
}


// Keys A and D move the point along u, keys W and S along v.
// event.code names the physical key, so it works with any keyboard layout.
function OnKeyDown(event) {
    switch (event.code) {
        case "KeyA": point.u -= STEP; break;
        case "KeyD": point.u += STEP; break;
        case "KeyS": point.v -= STEP; break;
        case "KeyW": point.v += STEP; break;
        default: return;
    }
    // the point stays inside the patch: -pi/2 <= u, v <= pi/2
    point.u = Math.min(Math.max(point.u, -Math.PI / 2), Math.PI / 2);
    point.v = Math.min(Math.max(point.v, -Math.PI / 2), Math.PI / 2);
    ShowPoint();
}


// Shows the coordinates of the point under the sliders
function ShowPoint() {
    let text = `u = ${point.u.toFixed(2)}, v = ${point.v.toFixed(2)}`;
    document.getElementById("pointValue").textContent = text;
}


/* Initialize the WebGL context. Called from init() */
function initGL() {
    let prog = createProgram( gl, vertexShaderSource, fragmentShaderSource );

    shProgram = new ShaderProgram('Basic', prog);
    shProgram.Use();

    shProgram.iAttribVertex              = gl.getAttribLocation(prog, "vertex");
    shProgram.iAttribNormal              = gl.getAttribLocation(prog, "normal");
    shProgram.iAttribTangent             = gl.getAttribLocation(prog, "tangent");
    shProgram.iAttribTexCoords           = gl.getAttribLocation(prog, "tex");
    shProgram.iModelViewProjectionMatrix = gl.getUniformLocation(prog, "ModelViewProjectionMatrix");
    shProgram.iModelViewMatrix           = gl.getUniformLocation(prog, "ModelViewMatrix");
    shProgram.iLightPosition             = gl.getUniformLocation(prog, "lightPosition");
    shProgram.iTMU0                      = gl.getUniformLocation(prog, "iTMU0");
    shProgram.iTMU1                      = gl.getUniformLocation(prog, "iTMU1");
    shProgram.iTMU2                      = gl.getUniformLocation(prog, "iTMU2");
    shProgram.iScalePoint                = gl.getUniformLocation(prog, "scalePoint");
    shProgram.iScale                     = gl.getUniformLocation(prog, "scale");
    shProgram.iLightSource               = gl.getUniformLocation(prog, "lightSource");

    surface = new Model('Surface');
    UpdateSurface();

    surface.idTextureDiffuse  = LoadTexture("./textures/diffuse.png");
    surface.idTextureSpecular = LoadTexture("./textures/specular.png");
    surface.idTextureNormal   = LoadTexture("./textures/normal.png");

    lightSphere = new Model('Light');
    lightSphere.BufferData(CreateSphereData(0.08, 16, 8));

    gl.enable(gl.DEPTH_TEST);
}


/* Creates a program for use in the WebGL context gl, and returns the
 * identifier for that program.  If an error occurs while compiling or
 * linking the program, an exception of type Error is thrown.  The error
 * string contains the compilation or linking error.  If no error occurs,
 * the program identifier is the return value of the function.
 * The second and third parameters are strings that contain the
 * source code for the vertex shader and for the fragment shader.
 */
function createProgram(gl, vShader, fShader) {
    let vsh = gl.createShader( gl.VERTEX_SHADER );
    gl.shaderSource(vsh,vShader);
    gl.compileShader(vsh);
    if ( ! gl.getShaderParameter(vsh, gl.COMPILE_STATUS) ) {
        throw new Error("Error in vertex shader:  " + gl.getShaderInfoLog(vsh));
     }
    let fsh = gl.createShader( gl.FRAGMENT_SHADER );
    gl.shaderSource(fsh, fShader);
    gl.compileShader(fsh);
    if ( ! gl.getShaderParameter(fsh, gl.COMPILE_STATUS) ) {
       throw new Error("Error in fragment shader:  " + gl.getShaderInfoLog(fsh));
    }
    let prog = gl.createProgram();
    gl.attachShader(prog,vsh);
    gl.attachShader(prog, fsh);
    gl.linkProgram(prog);
    if ( ! gl.getProgramParameter( prog, gl.LINK_STATUS) ) {
       throw new Error("Link error in program:  " + gl.getProgramInfoLog(prog));
    }
    return prog;
}


/**
 * initialization function that will be called when the page has loaded
 */
function init() {
    let canvas;
    try {
        canvas = document.getElementById("webglcanvas");
        gl = canvas.getContext("webgl");
        if ( ! gl ) {
            throw "Browser does not support WebGL";
        }
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not get a WebGL graphics context.</p>";
        return;
    }
    try {
        initGL();  // initialize the WebGL graphics context
    }
    catch (e) {
        document.getElementById("canvas-holder").innerHTML =
            "<p>Sorry, could not initialize the WebGL graphics context: " + e + "</p>";
        return;
    }

    spaceball = new TrackballRotator(canvas, null, 0);     // no callback: animate() redraws every frame

    window.addEventListener("keydown", OnKeyDown);
    UpdateScale();
    ShowPoint();

    animate();
}
