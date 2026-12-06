package cn.szzxai.sytime.android.features.campus

import android.content.Context
import android.graphics.RectF
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.opengl.Matrix
import android.view.Choreographer
import android.view.MotionEvent
import android.view.ViewConfiguration
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.pow
import kotlin.math.sin
import kotlin.math.sqrt

data class ProjectedPlaceLabel(
    val place: CampusPlace,
    val centerX: Float,
    val centerY: Float,
    val selected: Boolean,
    val widthPx: Float,
    val heightPx: Float,
) {
    fun overlaps(other: ProjectedPlaceLabel): Boolean =
        abs(centerX - other.centerX) < (widthPx + other.widthPx) / 2 &&
            abs(centerY - other.centerY) < (heightPx + other.heightPx) / 2
}

enum class CampusLabelChange { CONTENT, PROJECTION, STYLE }

/**
 * Packed GPU-ready geometry built offline on a background thread from CampusScene.json.
 */
class CompiledCampusScene(
    val overviewFlat: FloatArray,
    val overviewBuildings3D: FloatArray,
    val overviewBuildings2D: FloatArray,
    val experimentalAll: FloatArray,
    val placeHighlightOverview3D: Map<String, FloatArray>,
    val placeHighlightOverview2D: Map<String, FloatArray>,
    val placeHighlightExperimental: Map<String, FloatArray>,
    val placePolygons: List<Pair<String, List<List<CampusGeometry.Vec2>>>>,
) {
    companion object {
        // Vertex layout: pos(3) + normal(3) + lightColor(3) + darkColor(3) + lit(1) = 13 floats
        const val STRIDE_FLOATS = 13

        fun compile(data: CampusSceneData): CompiledCampusScene {
            val overviewFlatBuf = FloatArrayBuilder()
            val overviewBld3DBuf = FloatArrayBuilder()
            val overviewBld2DBuf = FloatArrayBuilder()
            val expBuf = FloatArrayBuilder()

            val highlightOv3D = mutableMapOf<String, FloatArrayBuilder>()
            val highlightOv2D = mutableMapOf<String, FloatArrayBuilder>()
            val highlightExp = mutableMapOf<String, FloatArrayBuilder>()
            val hitPolygons = mutableListOf<Pair<String, List<List<CampusGeometry.Vec2>>>>()

            for (shape in data.overview) {
                val rgb = CampusGeometry.parseHexColor(shape.color)
                val darkRgb = CampusMapPalette.darkRgbForHex(shape.color)
                val cleanedRings = shape.rings.map { CampusGeometry.cleanRing(it) }.filter { it.size >= 2 }
                if (cleanedRings.isEmpty()) continue

                if (!shape.line && !shape.place.isNullOrEmpty()) {
                    hitPolygons.add(shape.place to cleanedRings)
                }

                if (shape.building) {
                    val h = shape.height.toFloat()
                    val base = shape.base.toFloat()
                    emitPolygonShape(overviewBld3DBuf, cleanedRings, base, h, rgb, darkRgb, lit = true)
                    emitPolygonShape(overviewBld2DBuf, cleanedRings, 1f, 0f, rgb, darkRgb, lit = false)
                    shape.place?.let { pid ->
                        emitPolygonShape(highlightOv3D.getOrPut(pid) { FloatArrayBuilder() }, cleanedRings, base, h, rgb, darkRgb, lit = true)
                        emitPolygonShape(highlightOv2D.getOrPut(pid) { FloatArrayBuilder() }, cleanedRings, 1f, 0f, rgb, darkRgb, lit = false)
                    }
                } else if (shape.line) {
                    emitLineShape(overviewFlatBuf, cleanedRings, shape.width.toFloat(), shape.base.toFloat(), rgb, darkRgb)
                } else {
                    emitPolygonShape(overviewFlatBuf, cleanedRings, shape.base.toFloat(), shape.height.toFloat(), rgb, darkRgb, lit = false)
                    shape.place?.let { pid ->
                        emitPolygonShape(highlightOv3D.getOrPut(pid) { FloatArrayBuilder() }, cleanedRings, shape.base.toFloat() + 0.1f, shape.height.toFloat(), rgb, darkRgb, lit = false)
                        emitPolygonShape(highlightOv2D.getOrPut(pid) { FloatArrayBuilder() }, cleanedRings, shape.base.toFloat() + 0.1f, shape.height.toFloat(), rgb, darkRgb, lit = false)
                    }
                }
            }

            for (shape in data.experimental) {
                val rgb = CampusGeometry.parseHexColor(shape.color)
                val darkRgb = CampusMapPalette.darkRgbForHex(shape.color)
                val cleanedRings = shape.rings.map { CampusGeometry.cleanRing(it) }.filter { it.size >= 2 }
                if (cleanedRings.isEmpty()) continue
                if (shape.line) {
                    emitLineShape(expBuf, cleanedRings, shape.width.toFloat(), shape.base.toFloat(), rgb, darkRgb)
                } else {
                    val lit = shape.building
                    emitPolygonShape(expBuf, cleanedRings, shape.base.toFloat(), shape.height.toFloat(), rgb, darkRgb, lit = lit)
                    shape.place?.let { pid ->
                        emitPolygonShape(highlightExp.getOrPut(pid) { FloatArrayBuilder() }, cleanedRings, shape.base.toFloat(), shape.height.toFloat(), rgb, darkRgb, lit = lit)
                    }
                }
            }

            for (mesh in data.meshes) {
                val rgb = CampusGeometry.parseHexColor(mesh.color)
                val darkRgb = CampusMapPalette.darkRgbForHex(mesh.color)
                val verts = mesh.vertices
                val targetHighlight = mesh.place?.let { highlightExp.getOrPut(it) { FloatArrayBuilder() } }
                var i = 0
                while (i + 8 < verts.size) {
                    val ax = verts[i] - 500f
                    val ay = verts[i + 1]
                    val az = verts[i + 2] - 770f
                    val bx = verts[i + 3] - 500f
                    val by = verts[i + 4]
                    val bz = verts[i + 5] - 770f
                    val cx = verts[i + 6] - 500f
                    val cy = verts[i + 7]
                    val cz = verts[i + 8] - 770f

                    val ux = bx - ax
                    val uy = by - ay
                    val uz = bz - az
                    val vx = cx - ax
                    val vy = cy - ay
                    val vz = cz - az

                    var nx = uy * vz - uz * vy
                    var ny = uz * vx - ux * vz
                    var nz = ux * vy - uy * vx
                    val len = sqrt(nx * nx + ny * ny + nz * nz)
                    if (len > 1e-5f) {
                        nx /= len
                        ny /= len
                        nz /= len
                    } else {
                        nx = 0f; ny = 1f; nz = 0f
                    }
                    // Keep face normals pointing consistently outward/upward for double-sided shading
                    expBuf.addVertex(ax, ay, az, nx, ny, nz, rgb, darkRgb, 1f)
                    expBuf.addVertex(bx, by, bz, nx, ny, nz, rgb, darkRgb, 1f)
                    expBuf.addVertex(cx, cy, cz, nx, ny, nz, rgb, darkRgb, 1f)
                    if (targetHighlight != null) {
                        targetHighlight.addVertex(ax, ay, az, nx, ny, nz, rgb, darkRgb, 1f)
                        targetHighlight.addVertex(bx, by, bz, nx, ny, nz, rgb, darkRgb, 1f)
                        targetHighlight.addVertex(cx, cy, cz, nx, ny, nz, rgb, darkRgb, 1f)
                    }
                    i += 9
                }
            }

            return CompiledCampusScene(
                overviewFlat = overviewFlatBuf.toArray(),
                overviewBuildings3D = overviewBld3DBuf.toArray(),
                overviewBuildings2D = overviewBld2DBuf.toArray(),
                experimentalAll = expBuf.toArray(),
                placeHighlightOverview3D = highlightOv3D.mapValues { it.value.toArray() },
                placeHighlightOverview2D = highlightOv2D.mapValues { it.value.toArray() },
                placeHighlightExperimental = highlightExp.mapValues { it.value.toArray() },
                placePolygons = hitPolygons,
            )
        }

        private fun emitPolygonShape(
            out: FloatArrayBuilder,
            rings: List<List<CampusGeometry.Vec2>>,
            base: Float,
            height: Float,
            rgb: FloatArray,
            darkRgb: FloatArray,
            lit: Boolean,
        ) {
            val litFlag = if (lit) 1f else 0f
            val topY = base + height
            val tris = CampusGeometry.triangulate(rings)
            var i = 0
            while (i + 2 < tris.size) {
                val a = tris[i]
                val b = tris[i + 1]
                val c = tris[i + 2]
                out.addVertex(a.x, topY, a.y, 0f, 1f, 0f, rgb, darkRgb, litFlag)
                out.addVertex(b.x, topY, b.y, 0f, 1f, 0f, rgb, darkRgb, litFlag)
                out.addVertex(c.x, topY, c.y, 0f, 1f, 0f, rgb, darkRgb, litFlag)
                i += 3
            }

            if (height > 0.05f) {
                for (ring in rings) {
                    if (ring.size < 2) continue
                    for (idx in ring.indices) {
                        val p0 = ring[idx]
                        val p1 = ring[(idx + 1) % ring.size]
                        val dx = p1.x - p0.x
                        val dz = p1.y - p0.y
                        val len = hypot(dx.toDouble(), dz.toDouble()).toFloat()
                        if (len < 1e-4f) continue
                        val nx = dz / len
                        val nz = -dx / len

                        out.addVertex(p0.x, base, p0.y, nx, 0f, nz, rgb, darkRgb, litFlag)
                        out.addVertex(p1.x, base, p1.y, nx, 0f, nz, rgb, darkRgb, litFlag)
                        out.addVertex(p1.x, topY, p1.y, nx, 0f, nz, rgb, darkRgb, litFlag)

                        out.addVertex(p0.x, base, p0.y, nx, 0f, nz, rgb, darkRgb, litFlag)
                        out.addVertex(p1.x, topY, p1.y, nx, 0f, nz, rgb, darkRgb, litFlag)
                        out.addVertex(p0.x, topY, p0.y, nx, 0f, nz, rgb, darkRgb, litFlag)
                    }
                }
            }
        }

        private fun emitLineShape(
            out: FloatArrayBuilder,
            rings: List<List<CampusGeometry.Vec2>>,
            width: Float,
            y: Float,
            rgb: FloatArray,
            darkRgb: FloatArray,
        ) {
            val half = max(0.4f, width * 0.5f)
            for (ring in rings) {
                for (i in 0 until ring.size - 1) {
                    val a = ring[i]
                    val b = ring[i + 1]
                    val dx = b.x - a.x
                    val dz = b.y - a.y
                    val len = hypot(dx.toDouble(), dz.toDouble()).toFloat()
                    if (len < 1e-4f) continue
                    val px = -dz / len * half
                    val pz = dx / len * half

                    out.addVertex(a.x - px, y, a.y - pz, 0f, 1f, 0f, rgb, darkRgb, 0f)
                    out.addVertex(a.x + px, y, a.y + pz, 0f, 1f, 0f, rgb, darkRgb, 0f)
                    out.addVertex(b.x + px, y, b.y + pz, 0f, 1f, 0f, rgb, darkRgb, 0f)

                    out.addVertex(a.x - px, y, a.y - pz, 0f, 1f, 0f, rgb, darkRgb, 0f)
                    out.addVertex(b.x + px, y, b.y + pz, 0f, 1f, 0f, rgb, darkRgb, 0f)
                    out.addVertex(b.x - px, y, b.y - pz, 0f, 1f, 0f, rgb, darkRgb, 0f)
                }
            }
        }
    }
}

private class FloatArrayBuilder(initialCapacity: Int = 1024) {
    private var data = FloatArray(initialCapacity)
    private var size = 0

    fun addVertex(
        x: Float, y: Float, z: Float,
        nx: Float, ny: Float, nz: Float,
        rgb: FloatArray,
        darkRgb: FloatArray,
        lit: Float,
    ) {
        if (size + 13 > data.size) {
            data = data.copyOf(max(data.size * 2, size + 1024))
        }
        data[size++] = x
        data[size++] = y
        data[size++] = z
        data[size++] = nx
        data[size++] = ny
        data[size++] = nz
        data[size++] = rgb[0]
        data[size++] = rgb[1]
        data[size++] = rgb[2]
        data[size++] = darkRgb[0]
        data[size++] = darkRgb[1]
        data[size++] = darkRgb[2]
        data[size++] = lit
    }

    fun toArray(): FloatArray = data.copyOf(size)
}

/**
 * OpenGL ES 2.0 renderer for the offline Suzhou High School 2.5D/2D/Experimental campus model.
 */
class CampusGLRenderer : GLSurfaceView.Renderer {
    @Volatile
    var compiledScene: CompiledCampusScene? = null

    @Volatile
    var camera: CampusCamera = CampusCamera()

    @Volatile
    var mode: CampusMapMode = CampusMapMode.OVERVIEW

    @Volatile
    var selectedPlaceId: String? = null

    @Volatile
    var darkMode: Boolean = false

    private var program = 0
    private var aPos = 0
    private var aNormal = 0
    private var aColor = 0
    private var aDarkColor = 0
    private var aLit = 0
    private var uMvp = 0
    private var uEmission = 0
    private var uLightDir = 0
    private var uDarkMode = 0

    private var viewportWidth = 1
    private var viewportHeight = 1

    private var uploadedScene: CompiledCampusScene? = null
    private var vboOverviewFlat = 0
    private var countOverviewFlat = 0
    private var vboOverviewBld3D = 0
    private var countOverviewBld3D = 0
    private var vboOverviewBld2D = 0
    private var countOverviewBld2D = 0
    private var vboExperimental = 0
    private var countExperimental = 0

    private val projMatrix = FloatArray(16)
    private val viewMatrix = FloatArray(16)
    private val mvpMatrix = FloatArray(16)

    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0.941f, 0.933f, 0.898f, 1.0f) // #f0eee5
        GLES20.glEnable(GLES20.GL_DEPTH_TEST)
        GLES20.glDepthFunc(GLES20.GL_LEQUAL)
        GLES20.glDisable(GLES20.GL_CULL_FACE)

        val vs = compileShader(GLES20.GL_VERTEX_SHADER, VERTEX_SHADER)
        val fs = compileShader(GLES20.GL_FRAGMENT_SHADER, FRAGMENT_SHADER)
        program = GLES20.glCreateProgram()
        GLES20.glAttachShader(program, vs)
        GLES20.glAttachShader(program, fs)
        GLES20.glLinkProgram(program)
        GLES20.glDeleteShader(vs)
        GLES20.glDeleteShader(fs)

        aPos = GLES20.glGetAttribLocation(program, "aPos")
        aNormal = GLES20.glGetAttribLocation(program, "aNormal")
        aColor = GLES20.glGetAttribLocation(program, "aColor")
        aDarkColor = GLES20.glGetAttribLocation(program, "aDarkColor")
        aLit = GLES20.glGetAttribLocation(program, "aLit")
        uMvp = GLES20.glGetUniformLocation(program, "uMvp")
        uEmission = GLES20.glGetUniformLocation(program, "uEmission")
        uLightDir = GLES20.glGetUniformLocation(program, "uLightDir")
        uDarkMode = GLES20.glGetUniformLocation(program, "uDarkMode")

        uploadedScene = null
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        viewportWidth = max(1, width)
        viewportHeight = max(1, height)
        GLES20.glViewport(0, 0, viewportWidth, viewportHeight)
    }

    override fun onDrawFrame(gl: GL10?) {
        val isDark = darkMode
        val bg = if (isDark) CampusMapPalette.darkBackground else CampusMapPalette.lightBackground
        GLES20.glClearColor(bg[0], bg[1], bg[2], 1.0f)
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val scene = compiledScene ?: return
        if (uploadedScene !== scene) {
            uploadScene(scene)
            uploadedScene = scene
        }

        val cam = camera
        val activeMode = mode
        val aspect = viewportWidth.toDouble() / max(1, viewportHeight).toDouble()
        val halfH = cam.scale.toFloat()
        val halfW = (cam.scale * aspect).toFloat()

        Matrix.orthoM(projMatrix, 0, -halfW, halfW, -halfH, halfH, 1f, 10000f)

        // Exact camera orientation matching CampusAtlas.swift:
        // World-to-camera = RotateX(90 - pitch) * RotateY(+bearing) * Translate(-cam.x, 0, -cam.z) shifted back by 4000
        Matrix.setIdentityM(viewMatrix, 0)
        Matrix.translateM(viewMatrix, 0, 0f, 0f, -4000f)
        Matrix.rotateM(viewMatrix, 0, (90.0 - cam.pitch).toFloat(), 1f, 0f, 0f)
        Matrix.rotateM(viewMatrix, 0, cam.bearing.toFloat(), 0f, 1f, 0f)
        Matrix.translateM(viewMatrix, 0, -cam.x.toFloat(), 0f, -cam.z.toFloat())

        Matrix.multiplyMM(mvpMatrix, 0, projMatrix, 0, viewMatrix, 0)

        GLES20.glUseProgram(program)
        GLES20.glUniformMatrix4fv(uMvp, 1, false, mvpMatrix, 0)
        // Sun direction consistent with directional light (-0.7, -0.5, 0)
        GLES20.glUniform3f(uLightDir, 0.36f, 0.78f, 0.51f)
        GLES20.glUniform1f(uDarkMode, if (isDark) 1f else 0f)
        GLES20.glUniform3f(uEmission, 0f, 0f, 0f)

        when (activeMode) {
            CampusMapMode.OVERVIEW -> {
                drawVbo(vboOverviewFlat, countOverviewFlat)
                drawVbo(vboOverviewBld3D, countOverviewBld3D)
            }
            CampusMapMode.FLAT -> {
                drawVbo(vboOverviewFlat, countOverviewFlat)
                drawVbo(vboOverviewBld2D, countOverviewBld2D)
            }
            CampusMapMode.EXPERIMENTAL -> {
                drawVbo(vboExperimental, countExperimental)
            }
        }

        val sel = selectedPlaceId
        if (!sel.isNullOrEmpty()) {
            val highlightVerts = when (activeMode) {
                CampusMapMode.OVERVIEW -> scene.placeHighlightOverview3D[sel]
                CampusMapMode.FLAT -> scene.placeHighlightOverview2D[sel]
                CampusMapMode.EXPERIMENTAL -> scene.placeHighlightExperimental[sel]
            }
            if (highlightVerts != null && highlightVerts.isNotEmpty()) {
                GLES20.glEnable(GLES20.GL_POLYGON_OFFSET_FILL)
                GLES20.glPolygonOffset(-2f, -2f)
                if (isDark) {
                    GLES20.glUniform3f(uEmission, 0.18f, 0.34f, 0.22f)
                } else {
                    GLES20.glUniform3f(uEmission, 0.14f, 0.24f, 0.10f)
                }
                drawClientArray(highlightVerts)
                GLES20.glDisable(GLES20.GL_POLYGON_OFFSET_FILL)
            }
        }
    }

    private fun uploadScene(scene: CompiledCampusScene) {
        val old = intArrayOf(vboOverviewFlat, vboOverviewBld3D, vboOverviewBld2D, vboExperimental).filter { it != 0 }.toIntArray()
        if (old.isNotEmpty()) GLES20.glDeleteBuffers(old.size, old, 0)

        vboOverviewFlat = createVbo(scene.overviewFlat)
        countOverviewFlat = scene.overviewFlat.size / CompiledCampusScene.STRIDE_FLOATS
        vboOverviewBld3D = createVbo(scene.overviewBuildings3D)
        countOverviewBld3D = scene.overviewBuildings3D.size / CompiledCampusScene.STRIDE_FLOATS
        vboOverviewBld2D = createVbo(scene.overviewBuildings2D)
        countOverviewBld2D = scene.overviewBuildings2D.size / CompiledCampusScene.STRIDE_FLOATS
        vboExperimental = createVbo(scene.experimentalAll)
        countExperimental = scene.experimentalAll.size / CompiledCampusScene.STRIDE_FLOATS
    }

    private fun createVbo(data: FloatArray): Int {
        if (data.isEmpty()) return 0
        val ids = IntArray(1)
        GLES20.glGenBuffers(1, ids, 0)
        val buffer = ByteBuffer.allocateDirect(data.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
        buffer.put(data).position(0)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, ids[0])
        GLES20.glBufferData(GLES20.GL_ARRAY_BUFFER, data.size * 4, buffer, GLES20.GL_STATIC_DRAW)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
        return ids[0]
    }

    private fun drawVbo(vboId: Int, vertexCount: Int) {
        if (vboId == 0 || vertexCount <= 0) return
        val strideBytes = CompiledCampusScene.STRIDE_FLOATS * 4
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, vboId)
        GLES20.glEnableVertexAttribArray(aPos)
        GLES20.glVertexAttribPointer(aPos, 3, GLES20.GL_FLOAT, false, strideBytes, 0)
        GLES20.glEnableVertexAttribArray(aNormal)
        GLES20.glVertexAttribPointer(aNormal, 3, GLES20.GL_FLOAT, false, strideBytes, 3 * 4)
        GLES20.glEnableVertexAttribArray(aColor)
        GLES20.glVertexAttribPointer(aColor, 3, GLES20.GL_FLOAT, false, strideBytes, 6 * 4)
        GLES20.glEnableVertexAttribArray(aDarkColor)
        GLES20.glVertexAttribPointer(aDarkColor, 3, GLES20.GL_FLOAT, false, strideBytes, 9 * 4)
        GLES20.glEnableVertexAttribArray(aLit)
        GLES20.glVertexAttribPointer(aLit, 1, GLES20.GL_FLOAT, false, strideBytes, 12 * 4)
        GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, vertexCount)
        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
    }

    private fun drawClientArray(data: FloatArray) {
        val count = data.size / CompiledCampusScene.STRIDE_FLOATS
        if (count <= 0) return
        val strideBytes = CompiledCampusScene.STRIDE_FLOATS * 4
        val buf: FloatBuffer = ByteBuffer.allocateDirect(data.size * 4).order(ByteOrder.nativeOrder()).asFloatBuffer()
        buf.put(data)

        GLES20.glBindBuffer(GLES20.GL_ARRAY_BUFFER, 0)
        buf.position(0)
        GLES20.glEnableVertexAttribArray(aPos)
        GLES20.glVertexAttribPointer(aPos, 3, GLES20.GL_FLOAT, false, strideBytes, buf)
        buf.position(3)
        GLES20.glEnableVertexAttribArray(aNormal)
        GLES20.glVertexAttribPointer(aNormal, 3, GLES20.GL_FLOAT, false, strideBytes, buf)
        buf.position(6)
        GLES20.glEnableVertexAttribArray(aColor)
        GLES20.glVertexAttribPointer(aColor, 3, GLES20.GL_FLOAT, false, strideBytes, buf)
        buf.position(9)
        GLES20.glEnableVertexAttribArray(aDarkColor)
        GLES20.glVertexAttribPointer(aDarkColor, 3, GLES20.GL_FLOAT, false, strideBytes, buf)
        buf.position(12)
        GLES20.glEnableVertexAttribArray(aLit)
        GLES20.glVertexAttribPointer(aLit, 1, GLES20.GL_FLOAT, false, strideBytes, buf)

        GLES20.glDrawArrays(GLES20.GL_TRIANGLES, 0, count)
    }

    private fun compileShader(type: Int, src: String): Int {
        val id = GLES20.glCreateShader(type)
        GLES20.glShaderSource(id, src)
        GLES20.glCompileShader(id)
        return id
    }

    companion object {
        private const val VERTEX_SHADER = """
            attribute vec3 aPos;
            attribute vec3 aNormal;
            attribute vec3 aColor;
            attribute vec3 aDarkColor;
            attribute float aLit;
            uniform mat4 uMvp;
            uniform vec3 uLightDir;
            uniform vec3 uEmission;
            uniform float uDarkMode;
            varying vec3 vColor;
            void main() {
                gl_Position = uMvp * vec4(aPos, 1.0);
                float ndotl = abs(dot(normalize(aNormal), normalize(uLightDir)));
                float shade = mix(1.0, mix(0.72 + 0.34 * ndotl, 0.68 + 0.40 * ndotl, uDarkMode), aLit);
                vec3 baseColor = mix(aColor, aDarkColor, uDarkMode);
                vColor = clamp(baseColor * shade + uEmission, 0.0, 1.0);
            }
        """

        private const val FRAGMENT_SHADER = """
            precision mediump float;
            varying vec3 vColor;
            void main() {
                gl_FragColor = vec4(vColor, 1.0);
            }
        """
    }
}

/**
 * Interactive Android GLSurfaceView implementing full system map gestures:
 * - Single-finger pan with exponential fling deceleration
 * - Simultaneous two-finger pinch zoom & twist rotation around centroid
 * - Two-finger parallel vertical drag for pitch/tilt
 * - Double-tap zoom in & two-finger tap zoom out
 * - Tap on projected label or building footprint to pick place
 */
class CampusGLMapView(context: Context) : GLSurfaceView(context) {
    private val renderer = CampusGLRenderer()
    private val touchSlop = ViewConfiguration.get(context).scaledTouchSlop.toFloat()

    var reduceMotion: Boolean = false
    var onSelectPlace: ((CampusPlace) -> Unit)? = null
    var onLabelsUpdated: ((List<ProjectedPlaceLabel>, CampusLabelChange) -> Unit)? = null
    var isLabelInteractive: (String) -> Boolean = { true }
    var onCameraSummary: ((String) -> Unit)? = null

    private var places: List<CampusPlace> = emptyList()
    private var compiled: CompiledCampusScene? = null
    private var selectedId: String? = null
    private var mode: CampusMapMode = CampusMapMode.OVERVIEW
    private var darkMode: Boolean = false
    private var camera = CampusCamera()
    private var fitScale = 850.0
    private var isOverview = true
    private var lastCommands = intArrayOf(0, 0, 0, 0)
    private var visibleLabels: List<Pair<CampusPlace, RectF>> = emptyList()

    private data class LabelProjection(val camera: CampusCamera, val mode: CampusMapMode, val width: Int, val height: Int)

    private var lastLabelProjection: LabelProjection? = null
    private var lastLabelPlaces: List<CampusPlace> = emptyList()

    // Animation & inertia
    private var animFrom: CampusCamera? = null
    private var animTo: CampusCamera? = null
    private var animStartMs: Long = 0L
    private var animDurationMs: Long = 650L
    private var flingVx = 0f
    private var flingVy = 0f
    private var lastFrameNanos = 0L
    private var tickerRunning = false

    // Multi-touch gesture tracking
    private var activePointerCount = 0
    private var downX = 0f
    private var downY = 0f
    private var downTime = 0L
    private var lastSingleX = 0f
    private var lastSingleY = 0f
    private var lastMoveTime = 0L
    private var velX = 0f
    private var velY = 0f
    private var movedBeyondSlop = false
    private var lastTapTime = 0L
    private var lastTapX = 0f
    private var lastTapY = 0f
    private var twoFingerStartTime = 0L
    private var twoFingerMoved = false
    private var twoFingerOrigX0 = 0f
    private var twoFingerOrigY0 = 0f
    private var twoFingerOrigX1 = 0f
    private var twoFingerOrigY1 = 0f
    private var prevMidX = 0f
    private var prevMidY = 0f
    private var prevSpan = 0f
    private var prevAngle = 0.0
    private var tiltLocked = false
    private var gestureDecided = false

    private val frameCallback = object : Choreographer.FrameCallback {
        override fun doFrame(frameTimeNanos: Long) {
            if (!tickerRunning) return
            val from = animFrom
            val to = animTo
            if (from != null && to != null) {
                val nowMs = System.currentTimeMillis()
                val t = ((nowMs - animStartMs).toDouble() / max(1L, animDurationMs).toDouble()).coerceIn(0.0, 1.0)
                val eased = t * t * (3.0 - 2.0 * t)
                camera = CampusCamera(
                    x = from.x + (to.x - from.x) * eased,
                    z = from.z + (to.z - from.z) * eased,
                    scale = from.scale + (to.scale - from.scale) * eased,
                    bearing = from.bearing + (to.bearing - from.bearing) * eased,
                    pitch = from.pitch + (to.pitch - from.pitch) * eased,
                )
                applyCamera()
                if (t >= 1.0) {
                    stopMotion()
                } else {
                    Choreographer.getInstance().postFrameCallback(this)
                }
            } else if (hypot(flingVx.toDouble(), flingVy.toDouble()) >= 8.0) {
                val dt = ((frameTimeNanos - lastFrameNanos) / 1_000_000_000.0).coerceIn(0.0, 0.05)
                lastFrameNanos = frameTimeNanos
                moveByScreenDelta((flingVx * dt).toFloat(), (flingVy * dt).toFloat())
                val decay = 0.05.pow(dt).toFloat()
                flingVx *= decay
                flingVy *= decay
                Choreographer.getInstance().postFrameCallback(this)
            } else {
                stopMotion()
            }
        }
    }

    init {
        setEGLContextClientVersion(2)
        setEGLConfigChooser(8, 8, 8, 8, 16, 0)
        setRenderer(renderer)
        renderMode = RENDERMODE_WHEN_DIRTY
    }

    fun setScene(scene: CompiledCampusScene?) {
        if (compiled === scene) return
        compiled = scene
        renderer.compiledScene = scene
        applyCamera()
    }

    fun configure(
        places: List<CampusPlace>,
        selectedId: String?,
        mode: CampusMapMode,
        darkMode: Boolean = false,
        resetCmd: Int,
        zoomCmd: Int,
        northCmd: Int,
        pitchCmd: Int,
    ) {
        this.places = places
        if (this.darkMode != darkMode) {
            this.darkMode = darkMode
            renderer.darkMode = darkMode
            requestRender()
        }
        val modeChanged = this.mode != mode
        if (modeChanged) {
            stopMotion()
            this.mode = mode
            camera = camera.copy(pitch = mode.initialPitch)
            isOverview = false
        }
        renderer.mode = mode

        if (this.selectedId != selectedId) {
            this.selectedId = selectedId
            renderer.selectedPlaceId = selectedId
            val targetPlace = places.firstOrNull { it.id == selectedId }
            if (targetPlace != null) focusPlace(targetPlace)
        }

        if (lastCommands[0] != resetCmd) {
            isOverview = true
            animateTo(
                CampusCamera(
                    x = 0.0,
                    z = 0.0,
                    scale = fitScale,
                    bearing = mode.initialBearing,
                    pitch = mode.initialPitch,
                ),
            )
        }
        if (lastCommands[1] != zoomCmd) {
            val factor = if (zoomCmd > lastCommands[1]) 1.35 else 1.0 / 1.35
            zoomAnimated(factor)
        }
        if (lastCommands[2] != northCmd) {
            faceNorthAnimated()
        }
        if (lastCommands[3] != pitchCmd) {
            cyclePitchAnimated()
        }
        lastCommands = intArrayOf(resetCmd, zoomCmd, northCmd, pitchCmd)
        applyCamera()
    }

    fun focusPlace(place: CampusPlace) {
        if (width <= 0 || height <= 0) return
        val bearingRad = camera.bearing * PI / 180.0
        val w = abs(cos(bearingRad)) * (place.size + 120.0) + abs(sin(bearingRad)) * ((place.height ?: 40.0) + 120.0)
        val h = abs(sin(bearingRad)) * (place.size + 120.0) + abs(cos(bearingRad)) * ((place.height ?: 40.0) + 120.0)
        val targetScale = max(fitScale / 3.5, max(h, w * height.toDouble() / max(1, width).toDouble()) * 0.75)
        // Offset target upward so bottom detail sheet doesn't obscure the highlighted building
        val cosPitch = max(0.35, cos(camera.pitch * PI / 180.0))
        val offset = targetScale * 0.25 / cosPitch
        val tx = (place.x - 500.0) - sin(bearingRad) * offset
        val tz = (place.y - 770.0) + cos(bearingRad) * offset
        isOverview = false
        animateTo(camera.copy(x = tx, z = tz, scale = targetScale), durationMs = 650L)
    }

    override fun onSizeChanged(w: Int, h: Int, oldw: Int, oldh: Int) {
        super.onSizeChanged(w, h, oldw, oldh)
        if (w <= 0 || h <= 0) return
        val bearingRad = mode.initialBearing * PI / 180.0
        val spanW = abs(cos(bearingRad)) * 1000.0 + abs(sin(bearingRad)) * 1540.0
        val spanH = (abs(sin(bearingRad)) * 1000.0 + abs(cos(bearingRad)) * 1540.0) * cos(mode.initialPitch * PI / 180.0)
        fitScale = max(spanH, spanW * h.toDouble() / w.toDouble()) * 0.58
        if (isOverview) {
            camera = camera.copy(scale = fitScale)
        }
        applyCamera()
    }

    override fun onDetachedFromWindow() {
        stopMotion()
        super.onDetachedFromWindow()
    }

    private fun zoomAnimated(factor: Double) {
        stopMotion()
        isOverview = false
        animateTo(camera.copy(scale = camera.scale / factor), durationMs = 260L)
    }

    private fun faceNorthAnimated() {
        isOverview = false
        animateTo(camera.facingNorth(), durationMs = 400L)
    }

    private fun cyclePitchAnimated() {
        if (mode == CampusMapMode.FLAT) return
        val nextPitch = when {
            camera.pitch < 20.0 -> mode.initialPitch
            camera.pitch < 45.0 -> mode.maximumPitch
            else -> 0.0
        }
        isOverview = false
        animateTo(camera.copy(pitch = nextPitch), durationMs = 400L)
    }

    private fun animateTo(target: CampusCamera, durationMs: Long = 650L) {
        stopMotion()
        val constrained = target.constrained(mode, fitScale)
        if (reduceMotion) {
            camera = constrained
            applyCamera()
            return
        }
        animFrom = camera
        animTo = constrained
        animStartMs = System.currentTimeMillis()
        animDurationMs = durationMs
        startTicker()
    }

    private fun startTicker() {
        if (tickerRunning) return
        tickerRunning = true
        lastFrameNanos = System.nanoTime()
        Choreographer.getInstance().postFrameCallback(frameCallback)
    }

    fun stopMotion() {
        tickerRunning = false
        animFrom = null
        animTo = null
        flingVx = 0f
        flingVy = 0f
        Choreographer.getInstance().removeFrameCallback(frameCallback)
    }

    private fun applyCamera() {
        if (width <= 0 || height <= 0) return
        camera = camera.constrained(mode, fitScale)
        renderer.camera = camera
        requestRender()
        updateProjectedLabels()
        onCameraSummary?.invoke(
            "${mode.label}，方位 ${camera.compassBearing}°，俯仰 ${camera.pitch.toInt()}°",
        )
    }

    /**
     * Exact analytical world->screen projection matching the OpenGL orthographic view transform.
     */
    private fun projectWorld(wx: Double, wy: Double, wz: Double): Pair<Float, Float> {
        val rx = wx - camera.x
        val ry = wy
        val rz = wz - camera.z

        // Apply RotateY(+bearing)
        val b = camera.bearing * PI / 180.0
        val cb = cos(b)
        val sb = sin(b)
        val x1 = rx * cb + rz * sb
        val y1 = ry
        val z1 = -rx * sb + rz * cb

        // Apply RotateX(90 - pitch)
        val a = (90.0 - camera.pitch) * PI / 180.0
        val ca = cos(a)
        val sa = sin(a)
        val x2 = x1
        val y2 = y1 * ca - z1 * sa

        val pxPerUnit = height.toDouble() / (2.0 * camera.scale)
        val sx = (width * 0.5 + x2 * pxPerUnit).toFloat()
        val sy = (height * 0.5 - y2 * pxPerUnit).toFloat()
        return sx to sy
    }

    /**
     * Inverse raycast from screen pixel onto the ground plane (y = 0).
     */
    private fun screenToGround(sx: Float, sy: Float): Pair<Double, Double> {
        val unitsPerPx = (2.0 * camera.scale) / max(1, height).toDouble()
        val vx = (sx - width * 0.5) * unitsPerPx
        val vy = (height * 0.5 - sy) * unitsPerPx

        // In view space, ray origin is (vx, vy, 4000) and ray direction is (0, 0, -1).
        // Apply inverse RotateX(90 - pitch) => RotateX(-(90 - pitch))
        val a = -(90.0 - camera.pitch) * PI / 180.0
        val ca = cos(a)
        val sa = sin(a)
        // Ray direction in Y-rotated space: (0, sa, -ca); Wait:
        // RotateX(a) * (0,0,-1) = (0, sin(a), -cos(a))
        // RotateX(a) * (vx, vy, 4000) = (vx, vy*ca - 4000*sa, vy*sa + 4000*ca)
        val oy = vy * ca - 4000.0 * sa
        val oz = vy * sa + 4000.0 * ca
        val dy = sa
        val dz = -ca
        val t = if (abs(dy) > 1e-5) -oy / dy else 0.0
        val x1 = vx
        val z1 = oz + dz * t

        // Apply inverse RotateY(+bearing) => RotateY(-bearing)
        val b = -camera.bearing * PI / 180.0
        val cb = cos(b)
        val sb = sin(b)
        val wx = camera.x + (x1 * cb + z1 * sb)
        val wz = camera.z + (-x1 * sb + z1 * cb)
        return wx to wz
    }

    private fun moveByScreenDelta(dx: Float, dy: Float) {
        val cx = width * 0.5f
        val cy = height * 0.5f
        val (bx, bz) = screenToGround(cx, cy)
        val (ax, az) = screenToGround(cx + dx, cy + dy)
        camera = camera.copy(x = camera.x + (bx - ax), z = camera.z + (bz - az))
        isOverview = false
        applyCamera()
    }

    private fun transformAroundPivot(pivotX: Float, pivotY: Float, scaleFactor: Double, deltaBearing: Double) {
        val (bx, bz) = screenToGround(pivotX, pivotY)
        camera = camera.copy(
            scale = camera.scale / scaleFactor,
            bearing = camera.bearing + deltaBearing,
        ).constrained(mode, fitScale)
        val (ax, az) = screenToGround(pivotX, pivotY)
        camera = camera.copy(x = camera.x + (bx - ax), z = camera.z + (bz - az))
        isOverview = false
        applyCamera()
    }

    private fun updateProjectedLabels() {
        val density = resources.displayMetrics.density
        val padX = 10f * density
        val labelH = 26f * density
        val occupied = mutableListOf<RectF>()
        val shown = mutableListOf<ProjectedPlaceLabel>()
        val hitBoxes = mutableListOf<Pair<CampusPlace, RectF>>()

        val sorted = places.sortedBy {
            when {
                it.id == selectedId -> 0
                mode != CampusMapMode.EXPERIMENTAL && it.groundLabel -> 1
                else -> 2
            }
        }
        for (place in sorted) {
            val atGround = mode == CampusMapMode.FLAT || (mode == CampusMapMode.OVERVIEW && place.groundLabel)
            val yElev = if (atGround) 2.0 else 32.0
            val (px, py) = projectWorld(place.x - 500.0, yElev, place.y - 770.0)
            val estW = (place.name.length * 11.5f + 22f) * density
            val rect = RectF(px - estW / 2f, py - labelH / 2f, px + estW / 2f, py + labelH / 2f)
            if (rect.right < 0f || rect.left > width || rect.bottom < 0f || rect.top > height) continue
            val padded = RectF(rect.left - padX * 0.4f, rect.top - 3f * density, rect.right + padX * 0.4f, rect.bottom + 3f * density)
            if (occupied.any { RectF.intersects(it, padded) }) continue
            occupied.add(rect)
            hitBoxes.add(place to rect)
            shown.add(ProjectedPlaceLabel(place, px, py, place.id == selectedId, estW, labelH))
        }
        val projection = LabelProjection(camera, mode, width, height)
        val change = when {
            lastLabelProjection == null -> CampusLabelChange.CONTENT
            projection != lastLabelProjection -> CampusLabelChange.PROJECTION
            places != lastLabelPlaces -> CampusLabelChange.CONTENT
            hitBoxes.map { it.first.id } != visibleLabels.map { it.first.id } -> CampusLabelChange.PROJECTION
            else -> CampusLabelChange.STYLE
        }
        lastLabelProjection = projection
        lastLabelPlaces = places
        visibleLabels = hitBoxes
        onLabelsUpdated?.invoke(shown, change)
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        val actionMasked = event.actionMasked
        val count = event.pointerCount

        when (actionMasked) {
            MotionEvent.ACTION_DOWN -> {
                stopMotion()
                parent?.requestDisallowInterceptTouchEvent(true)
                activePointerCount = 1
                downX = event.x
                downY = event.y
                lastSingleX = event.x
                lastSingleY = event.y
                downTime = event.eventTime
                lastMoveTime = event.eventTime
                velX = 0f
                velY = 0f
                movedBeyondSlop = false
                return true
            }

            MotionEvent.ACTION_POINTER_DOWN -> {
                stopMotion()
                if (count == 2) {
                    activePointerCount = 2
                    twoFingerStartTime = event.eventTime
                    twoFingerMoved = false
                    gestureDecided = false
                    tiltLocked = false
                    twoFingerOrigX0 = event.getX(0)
                    twoFingerOrigY0 = event.getY(0)
                    twoFingerOrigX1 = event.getX(1)
                    twoFingerOrigY1 = event.getY(1)
                    prevMidX = (twoFingerOrigX0 + twoFingerOrigX1) * 0.5f
                    prevMidY = (twoFingerOrigY0 + twoFingerOrigY1) * 0.5f
                    prevSpan = hypot((twoFingerOrigX1 - twoFingerOrigX0).toDouble(), (twoFingerOrigY1 - twoFingerOrigY0).toDouble()).toFloat()
                    prevAngle = atan2((twoFingerOrigY1 - twoFingerOrigY0).toDouble(), (twoFingerOrigX1 - twoFingerOrigX0).toDouble())
                }
                return true
            }

            MotionEvent.ACTION_MOVE -> {
                if (count == 1 && activePointerCount == 1) {
                    val x = event.x
                    val y = event.y
                    if (!movedBeyondSlop && hypot((x - downX).toDouble(), (y - downY).toDouble()) > touchSlop) {
                        movedBeyondSlop = true
                    }
                    if (movedBeyondSlop) {
                        val dx = x - lastSingleX
                        val dy = y - lastSingleY
                        val dtSec = max(0.004f, (event.eventTime - lastMoveTime) / 1000f)
                        velX = velX * 0.4f + (dx / dtSec) * 0.6f
                        velY = velY * 0.4f + (dy / dtSec) * 0.6f
                        moveByScreenDelta(dx, dy)
                    }
                    lastSingleX = x
                    lastSingleY = y
                    lastMoveTime = event.eventTime
                } else if (count >= 2) {
                    val x0 = event.getX(0)
                    val y0 = event.getY(0)
                    val x1 = event.getX(1)
                    val y1 = event.getY(1)
                    val midX = (x0 + x1) * 0.5f
                    val midY = (y0 + y1) * 0.5f
                    val span = max(10f, hypot((x1 - x0).toDouble(), (y1 - y0).toDouble()).toFloat())
                    val angle = atan2((y1 - y0).toDouble(), (x1 - x0).toDouble())

                    val ax = x0 - twoFingerOrigX0
                    val ay = y0 - twoFingerOrigY0
                    val bx = x1 - twoFingerOrigX1
                    val by = y1 - twoFingerOrigY1
                    if (hypot(ax.toDouble(), ay.toDouble()) > touchSlop || hypot(bx.toDouble(), by.toDouble()) > touchSlop) {
                        twoFingerMoved = true
                    }

                    if (!gestureDecided && mode != CampusMapMode.FLAT) {
                        val diffDist = hypot((ax - bx).toDouble(), (ay - by).toDouble())
                        val minVert = minOf(abs(ay), abs(by))
                        if (diffDist > 28.0) {
                            gestureDecided = true
                            tiltLocked = false
                        } else if (minVert > 16f && ay * by > 0f && abs(ay + by) > abs(ax + bx) * 1.5f) {
                            gestureDecided = true
                            tiltLocked = true
                        }
                    }

                    if (tiltLocked && mode != CampusMapMode.FLAT) {
                        val dy = midY - prevMidY
                        camera = camera.copy(pitch = camera.pitch - dy * 0.22)
                        isOverview = false
                        applyCamera()
                    } else {
                        val panDx = midX - prevMidX
                        val panDy = midY - prevMidY
                        if (abs(panDx) > 0.1f || abs(panDy) > 0.1f) {
                            moveByScreenDelta(panDx, panDy)
                        }
                        val scaleFactor = if (prevSpan > 10f) (span / prevSpan).toDouble().coerceIn(0.7, 1.4) else 1.0
                        var deltaRad = angle - prevAngle
                        while (deltaRad > PI) deltaRad -= 2.0 * PI
                        while (deltaRad < -PI) deltaRad += 2.0 * PI
                        val deltaDeg = -deltaRad * 180.0 / PI
                        transformAroundPivot(midX, midY, scaleFactor, deltaDeg)
                    }

                    prevMidX = midX
                    prevMidY = midY
                    prevSpan = span
                    prevAngle = angle
                }
                return true
            }

            MotionEvent.ACTION_POINTER_UP -> {
                if (activePointerCount == 2 && !twoFingerMoved && (event.eventTime - twoFingerStartTime) < 280L) {
                    // Two-finger tap -> zoom out around midpoint
                    transformAroundPivot(prevMidX, prevMidY, 1.0 / 1.7, 0.0)
                }
                activePointerCount = count - 1
                if (activePointerCount == 1) {
                    val remaining = if (event.actionIndex == 0) 1 else 0
                    lastSingleX = event.getX(remaining)
                    lastSingleY = event.getY(remaining)
                    movedBeyondSlop = true
                }
                return true
            }

            MotionEvent.ACTION_UP -> {
                if (activePointerCount == 1 && !movedBeyondSlop && (event.eventTime - downTime) < 300L) {
                    val isDoubleTap = (event.eventTime - lastTapTime) < 300L &&
                        hypot((event.x - lastTapX).toDouble(), (event.y - lastTapY).toDouble()) < touchSlop * 4f
                    if (isDoubleTap) {
                        lastTapTime = 0L
                        transformAroundPivot(event.x, event.y, 1.7, 0.0)
                    } else {
                        lastTapTime = event.eventTime
                        lastTapX = event.x
                        lastTapY = event.y
                        handleSingleTap(event.x, event.y)
                    }
                } else if (activePointerCount == 1 && movedBeyondSlop && !reduceMotion) {
                    if (hypot(velX.toDouble(), velY.toDouble()) > 80.0) {
                        flingVx = velX.coerceIn(-4000f, 4000f)
                        flingVy = velY.coerceIn(-4000f, 4000f)
                        startTicker()
                    }
                }
                activePointerCount = 0
                return true
            }

            MotionEvent.ACTION_CANCEL -> {
                activePointerCount = 0
                return true
            }
        }
        return super.onTouchEvent(event)
    }

    private fun handleSingleTap(x: Float, y: Float) {
        // 1. Check visible place labels first
        val labelHit = visibleLabels.firstOrNull { (place, rect) ->
            rect.contains(x, y) && isLabelInteractive(place.id)
        }?.first
        if (labelHit != null) {
            onSelectPlace?.invoke(labelHit)
            return
        }
        // 2. Raycast onto ground plane and test against building footprints
        val (wx, wz) = screenToGround(x, y)
        val scene = compiled
        if (scene != null) {
            val hitPlaceId = scene.placePolygons.firstOrNull { (_, rings) ->
                CampusGeometry.pointInPolygon(wx.toFloat(), wz.toFloat(), rings)
            }?.first
            if (hitPlaceId != null) {
                places.firstOrNull { it.id == hitPlaceId }?.let {
                    onSelectPlace?.invoke(it)
                    return
                }
            }
        }
        // 3. Nearest place within generous touch radius in world units
        val unitsRadius = max(34.0, (camera.scale / max(1, height).toDouble()) * 72.0)
        val nearest = places.minByOrNull { place ->
            hypot((place.x - 500.0) - wx, (place.y - 770.0) - wz)
        }
        if (nearest != null && hypot((nearest.x - 500.0) - wx, (nearest.y - 770.0) - wz) <= unitsRadius) {
            onSelectPlace?.invoke(nearest)
        }
    }
}
