package id.pakdesurya.mobile

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothSocket
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Build
import android.util.Base64
import com.facebook.react.bridge.*
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.nio.charset.Charset
import java.util.UUID
import java.util.concurrent.Executors

class RongtaPrinterModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val executor = Executors.newSingleThreadExecutor()
    private val spp = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")

    override fun getName() = "RongtaPrinter"

    override fun getConstants(): MutableMap<String, Any> = hashMapOf(
        "API_BASE_URL" to BuildConfig.API_BASE_URL
    )

    @ReactMethod
    fun getPairedDevices(promise: Promise) {
        try {
            val adapter = BluetoothAdapter.getDefaultAdapter()
                ?: throw IllegalStateException("Bluetooth tidak tersedia pada perangkat ini")
            if (!adapter.isEnabled) throw IllegalStateException("Aktifkan Bluetooth terlebih dahulu")
            val result = Arguments.createArray()
            adapter.bondedDevices.sortedBy { it.name ?: it.address }.forEach { device ->
                val item = Arguments.createMap()
                item.putString("name", device.name ?: "Bluetooth device")
                item.putString("address", device.address)
                result.pushMap(item)
            }
            promise.resolve(result)
        } catch (error: SecurityException) {
            promise.reject("BLUETOOTH_PERMISSION", "Izin Bluetooth belum diberikan", error)
        } catch (error: Exception) {
            promise.reject("BLUETOOTH_LIST_FAILED", error.message, error)
        }
    }

    @ReactMethod
    fun printText(address: String, text: String, promise: Promise) {
        executor.execute {
            try {
                val payload = byteArrayOf(0x1B, 0x40) +
                    text.toByteArray(Charset.forName("IBM850")) +
                    byteArrayOf(0x1B, 0x64, 0x03)
                sendPayload(address, payload)
                promise.resolve(true)
            } catch (error: Exception) {
                promise.reject("PRINTER_PRINT_FAILED", error.message ?: "Gagal mencetak struk", error)
            }
        }
    }

    @ReactMethod
    fun printTextWithLogo(address: String, logoBase64: String, text: String, promise: Promise) {
        executor.execute {
            try {
                val payload = ByteArrayOutputStream()
                payload.write(byteArrayOf(0x1B, 0x40)) // Initialize printer
                payload.write(byteArrayOf(0x1B, 0x61, 0x01)) // Center logo
                payload.write(buildRasterLogo(logoBase64))
                payload.write(byteArrayOf(0x0A))
                // Center the store name and tagline using printer alignment commands,
                // not leading spaces (which are trimmed by receipt text sanitization).
                val lines = text.split("\\r\\n")
                lines.forEachIndexed { index, line ->
                    if (index < 2) {
                        payload.write(byteArrayOf(0x1B, 0x61, 0x01)) // Center
                    } else {
                        payload.write(byteArrayOf(0x1B, 0x61, 0x00)) // Left
                    }
                    payload.write(line.toByteArray(Charset.forName("IBM850")))
                    payload.write(byteArrayOf(0x0A))
                }
                payload.write(byteArrayOf(0x1B, 0x61, 0x00, 0x1B, 0x64, 0x03))
                sendPayload(address, payload.toByteArray())
                promise.resolve(true)
            } catch (error: Exception) {
                promise.reject("PRINTER_PRINT_FAILED", error.message ?: "Gagal mencetak logo dan struk", error)
            }
        }
    }

    private fun buildRasterLogo(logoBase64: String): ByteArray {
        val encoded = logoBase64.substringAfter(",", logoBase64)
        val sourceBytes = Base64.decode(encoded, Base64.DEFAULT)
        val source = BitmapFactory.decodeByteArray(sourceBytes, 0, sourceBytes.size)
            ?: throw IllegalArgumentException("Logo tidak dapat dibaca.")
        val targetWidth = 180
        val targetHeight = maxOf(1, (source.height * targetWidth.toFloat() / source.width).toInt())
        val bitmap = Bitmap.createScaledBitmap(source, targetWidth, targetHeight, true)
        if (bitmap !== source) source.recycle()

        val bytesPerRow = (targetWidth + 7) / 8
        val raster = ByteArrayOutputStream()
        // ESC/POS GS v 0 raster bit image command.
        raster.write(byteArrayOf(
            0x1D, 0x76, 0x30, 0x00,
            (bytesPerRow and 0xFF).toByte(),
            ((bytesPerRow shr 8) and 0xFF).toByte(),
            (targetHeight and 0xFF).toByte(),
            ((targetHeight shr 8) and 0xFF).toByte()
        ))
        for (y in 0 until targetHeight) {
            for (byteIndex in 0 until bytesPerRow) {
                var packed = 0
                for (bit in 0..7) {
                    val x = byteIndex * 8 + bit
                    if (x < targetWidth) {
                        val color = bitmap.getPixel(x, y)
                        val alpha = android.graphics.Color.alpha(color)
                        val red = (android.graphics.Color.red(color) * alpha + 255 * (255 - alpha)) / 255
                        val green = (android.graphics.Color.green(color) * alpha + 255 * (255 - alpha)) / 255
                        val blue = (android.graphics.Color.blue(color) * alpha + 255 * (255 - alpha)) / 255
                        val luminance = (red * 299 + green * 587 + blue * 114) / 1000
                        if (luminance < 180) packed = packed or (1 shl (7 - bit))
                    }
                }
                raster.write(packed)
            }
        }
        bitmap.recycle()
        return raster.toByteArray()
    }

    private fun sendPayload(address: String, payload: ByteArray) {
        var socket: BluetoothSocket? = null
        try {
            val adapter = BluetoothAdapter.getDefaultAdapter()
                ?: throw IllegalStateException("Bluetooth tidak tersedia")
            if (!adapter.isEnabled) throw IllegalStateException("Bluetooth tidak aktif")
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                reactApplicationContext.checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT) != android.content.pm.PackageManager.PERMISSION_GRANTED
            ) throw SecurityException("Izin BLUETOOTH_CONNECT belum diberikan")

            val device = adapter.getRemoteDevice(address)
            var connected = false
            var lastError: Exception? = null
            for (attempt in 1..2) {
                try {
                    socket = if (attempt == 1) device.createRfcommSocketToServiceRecord(spp)
                             else device.createInsecureRfcommSocketToServiceRecord(spp)
                    socket?.connect()
                    connected = true
                    break
                } catch (connectError: Exception) {
                    lastError = connectError
                    try { socket?.close() } catch (_: Exception) {}
                    socket = null
                    if (attempt == 1) Thread.sleep(250)
                }
            }
            if (!connected) throw lastError ?: IOException("Tidak dapat terhubung ke printer")

            val output = socket!!.outputStream
            var offset = 0
            val chunkSize = 64
            while (offset < payload.size) {
                val length = minOf(chunkSize, payload.size - offset)
                output.write(payload, offset, length)
                output.flush()
                offset += length
                if (offset < payload.size) Thread.sleep(30)
            }
            Thread.sleep(1000)
        } finally {
            try { socket?.outputStream?.flush() } catch (_: Exception) {}
            try { socket?.close() } catch (_: IOException) {}
            try { Thread.sleep(300) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
        }
    }

    override fun invalidate() {
        executor.shutdown()
        super.invalidate()
    }
}
