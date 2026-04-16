package com.examapp.security

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentValues
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.*
import android.os.Build
import android.provider.MediaStore
import android.util.Base64
import androidx.camera.core.*
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import kotlinx.coroutines.*
import timber.log.Timber
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * PhotoCaptureHelper – captures a selfie from the front-facing camera
 * and provides utilities for compression and basic face verification.
 *
 * Uses CameraX for camera access.
 */
class PhotoCaptureHelper(private val context: Context) {

    private var cameraProvider: ProcessCameraProvider? = null
    private var imageCaptureUseCase: ImageCapture? = null
    private var previewUseCase: Preview? = null
    private lateinit var cameraExecutor: ExecutorService
    private var captureJob: CompletableDeferred<String>? = null

    private val tempPhotoDir: File by lazy {
        File(context.cacheDir, "exam_photos").also { it.mkdirs() }
    }

    // ------------------------------------------------------------------ //
    //  Public API
    // ------------------------------------------------------------------ //

    /**
     * Initialise the camera provider. Must be called before [captureSelfie].
     * The caller should pass in a [PreviewView] to display the camera feed, or null
     * if a headless capture is desired.
     */
    @SuppressLint("UnsafeOptInUsageError")
    suspend fun initialiseCamera(previewView: PreviewView? = null): Boolean {
        return try {
            cameraProvider = ProcessCameraProvider.getInstance(context).await()
            cameraExecutor = Executors.newSingleThreadExecutor()

            // Select front-facing camera
            val cameraSelector = CameraSelector.DEFAULT_FRONT_CAMERA

            previewView?.let {
                previewUseCase = Preview.Builder().build().also {
                    it.surfaceProvider = it.surfaceProvider
                }
            }

            imageCaptureUseCase = ImageCapture.Builder()
                .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                .setTargetRotation(Surface.ROTATION_0)
                .build()

            try {
                cameraProvider?.unbindAll()
                val useCases = mutableListOf<UseCase>()
                previewUseCase?.let { useCases.add(it) }
                imageCaptureUseCase?.let { useCases.add(it) }
                cameraProvider?.bindToLifecycle(
                    /* lifecycleOwner = */ androidx.lifecycle.ProcessLifecycleOwner.get(),
                    cameraSelector,
                    *useCases.toTypedArray()
                )
                Timber.d("Camera initialised successfully")
                true
            } catch (e: Exception) {
                Timber.e(e, "Failed to bind camera use cases")
                false
            }
        } catch (e: Exception) {
            Timber.e(e, "Failed to get camera provider")
            false
        }
    }

    /**
     * Capture a selfie and return the Base64-encoded JPEG (with data URI prefix).
     * Must call [initialiseCamera] first.
     *
     * This is a suspend function that returns when the capture completes (or times out).
     */
    suspend fun captureSelfie(): String {
        val ic = imageCaptureUseCase
            ?: return """{"error":"camera_not_initialised"}"""

        if (!hasCameraPermission()) {
            return """{"error":"permission_denied"}"""
        }

        return try {
            val deferred = CompletableDeferred<String>()
            captureJob = deferred

            val outputFile = File(tempPhotoDir, "selfie_${System.currentTimeMillis()}.jpg")

            val outputOptions = ImageCapture.OutputFileOptions.Builder(outputFile).build()

            ic.takePicture(
                outputOptions,
                ContextCompat.getMainExecutor(context),
                object : ImageCapture.OnImageSavedCallback {
                    override fun onImageSaved(output: ImageCapture.OutputFileResults) {
                        Timber.d("Selfie saved to ${outputFile.absolutePath}")
                        val base64 = fileToBase64(outputFile)
                        // Delete temp file after encoding
                        outputFile.delete()
                        deferred.complete(base64)
                    }

                    override fun onError(exception: ImageCaptureException) {
                        Timber.e(exception, "Selfie capture failed")
                        deferred.complete("""{"error":"capture_failed"}""")
                    }
                }
            )

            // Wait for capture with timeout (15 seconds)
            withTimeoutOrNull(15_000L) { deferred.await() }
                ?: """{"error":"capture_timeout"}"""
        } catch (e: CancellationException) {
            """{"error":"capture_cancelled"}"""
        } catch (e: Exception) {
            Timber.e(e, "Error during selfie capture")
            """{"error":"${e.message}"}"""
        }
    }

    /**
     * Shutdown camera resources.
     */
    fun shutdown() {
        try {
            cameraProvider?.unbindAll()
            cameraProvider = null
            imageCaptureUseCase = null
            previewUseCase = null
            cameraExecutor.shutdown()
        } catch (e: Exception) {
            Timber.e(e, "Error shutting down camera")
        }
    }

    /**
     * Compress a Base64 JPEG image to a target quality (0-100).
     * @param base64Image  Base64 string (optionally with data URI prefix).
     * @param quality  JPEG quality 0-100 (default 50).
     * @return  Compressed Base64 string with data URI prefix.
     */
    fun compressPhoto(base64Image: String, quality: Int = 50): String {
        return try {
            val raw = base64Image
                .removePrefix("data:image/jpeg;base64,")
                .removePrefix("data:image/png;base64,")

            val bytes = Base64.decode(raw, Base64.DEFAULT)
            val bitmap = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                ?: return """{"error":"invalid_image"}"""

            // Scale down if very large
            val maxDim = 1024
            val scaled = if (bitmap.width > maxDim || bitmap.height > maxDim) {
                val ratio = maxDim.toFloat() / maxOf(bitmap.width, bitmap.height)
                Bitmap.createScaledBitmap(bitmap, (bitmap.width * ratio).toInt(), (bitmap.height * ratio).toInt(), true)
            } else bitmap

            val stream = ByteArrayOutputStream()
            stream.use {
                scaled.compress(Bitmap.CompressFormat.JPEG, quality, it)
            }
            val compressed = Base64.encodeToString(stream.toByteArray(), Base64.NO_WRAP)
            "data:image/jpeg;base64,$compressed"
        } catch (e: Exception) {
            Timber.e(e, "Error compressing photo")
            """{"error":"compression_failed"}"""
        }
    }

    /**
     * Basic face verification: check if two Base64 images contain a face
     * by doing a simple centre-of-image brightness / skin-tone analysis.
     *
     * This is NOT a full facial recognition system – it simply confirms
     * that both photos contain a plausible face-like region.
     *
     * @return  [FaceVerificationResult]
     */
    fun verifyFace(capturedPhoto: String, referencePhoto: String): FaceVerificationResult {
        return try {
            val captured = decodeBitmap(capturedPhoto)
            val reference = decodeBitmap(referencePhoto)

            if (captured == null || reference == null) {
                return FaceVerificationResult(
                    hasFace = false,
                    matchScore = 0f,
                    reason = "INVALID_IMAGE"
                )
            }

            val capturedHasFace = detectFaceRegion(captured)
            val referenceHasFace = detectFaceRegion(reference)

            if (!capturedHasFace || !referenceHasFace) {
                return FaceVerificationResult(
                    hasFace = false,
                    matchScore = 0f,
                    reason = if (!capturedHasFace) "NO_FACE_CAPTURED" else "NO_FACE_REFERENCE"
                )
            }

            // Simple brightness/histogram comparison for a rough "match" score
            val score = compareImageHistograms(captured, reference)

            FaceVerificationResult(
                hasFace = true,
                matchScore = score,
                reason = if (score > 0.5f) "LIKELY_MATCH" else "POSSIBLE_MISMATCH"
            )
        } catch (e: Exception) {
            Timber.e(e, "Error during face verification")
            FaceVerificationResult(
                hasFace = false,
                matchScore = 0f,
                reason = "ERROR"
            )
        }
    }

    /**
     * Delete all cached photos.
     */
    fun clearCachedPhotos() {
        tempPhotoDir.listFiles()?.forEach { it.delete() }
        Timber.d("Cached photos cleared")
    }

    // ------------------------------------------------------------------ //
    //  Helpers
    // ------------------------------------------------------------------ //

    private fun hasCameraPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            context, Manifest.permission.CAMERA
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun fileToBase64(file: File): String {
        val bytes = file.readBytes()
        val encoded = Base64.encodeToString(bytes, Base64.NO_WRAP)
        return "data:image/jpeg;base64,$encoded"
    }

    private fun decodeBitmap(base64Image: String): Bitmap? {
        return try {
            val raw = base64Image
                .removePrefix("data:image/jpeg;base64,")
                .removePrefix("data:image/png;base64,")

            val bytes = Base64.decode(raw, Base64.DEFAULT)
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
        } catch (e: Exception) {
            Timber.e(e, "Error decoding bitmap")
            null
        }
    }

    /**
     * Very basic face-region detection:
     * Assume face is in the upper-center of the image.
     * Check for a region with skin-like tone (R > G > B, brightness in a range).
     */
    private fun detectFaceRegion(bitmap: Bitmap): Boolean {
        val w = bitmap.width
        val h = bitmap.height

        // Upper centre quadrant (typical selfie face area)
        val region = Rect(w / 4, 0, w * 3 / 4, h / 2)
        var skinPixels = 0
        var totalPixels = 0

        // Sample every 4th pixel for performance
        for (x in region.left until region.right step 4) {
            for (y in region.top until region.bottom step 4) {
                val pixel = bitmap.getPixel(x, y)
                val r = Color.red(pixel)
                val g = Color.green(pixel)
                val b = Color.blue(pixel)

                // Skin tone heuristic: R dominant, moderate brightness
                if (r > 60 && g > 40 && b > 20 &&
                    r > g && r > b &&
                    (r - g) > 15 &&
                    r in 60..250 && g in 40..230
                ) {
                    skinPixels++
                }
                totalPixels++
            }
        }

        // If more than 15% of sampled pixels are skin-like, consider a face present
        return totalPixels > 0 && (skinPixels.toFloat() / totalPixels) > 0.15f
    }

    /**
     * Compare two images using a simple colour histogram correlation.
     * Returns a value between 0.0 (completely different) and 1.0 (identical).
     */
    private fun compareImageHistograms(bmp1: Bitmap, bmp2: Bitmap): Float {
        // Down-sample to small size for comparison
        val size = 32
        val scaled1 = Bitmap.createScaledBitmap(bmp1, size, size, true)
        val scaled2 = Bitmap.createScaledBitmap(bmp2, size, size, true)

        val hist1 = computeHistogram(scaled1)
        val hist2 = computeHistogram(scaled2)

        // Cosine similarity
        var dotProduct = 0f
        var norm1 = 0f
        var norm2 = 0f
        for (i in hist1.indices) {
            dotProduct += hist1[i] * hist2[i]
            norm1 += hist1[i] * hist1[i]
            norm2 += hist2[i] * hist2[i]
        }
        return if (norm1 > 0 && norm2 > 0) dotProduct / (kotlin.math.sqrt(norm1) * kotlin.math.sqrt(norm2))
        else 0f
    }

    private fun computeHistogram(bitmap: Bitmap): FloatArray {
        val hist = FloatArray(256) // brightness histogram
        for (x in 0 until bitmap.width) {
            for (y in 0 until bitmap.height) {
                val pixel = bitmap.getPixel(x, y)
                val brightness = (Color.red(pixel) + Color.green(pixel) + Color.blue(pixel)) / 3
                hist[brightness]++
            }
        }
        // Normalise
        val max = hist.maxOrNull() ?: 1f
        for (i in hist.indices) hist[i] /= max
        return hist
    }

    // ------------------------------------------------------------------ //
    //  Data classes
    // ------------------------------------------------------------------ //

    data class FaceVerificationResult(
        val hasFace: Boolean,
        val matchScore: Float,
        val reason: String
    )
}
