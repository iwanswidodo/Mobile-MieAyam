package id.pakdesurya.mobile

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothSocket
import android.os.Build
import com.facebook.react.bridge.*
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
            var socket: BluetoothSocket? = null
            var failure: Exception? = null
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
                val payload = byteArrayOf(0x1B, 0x40) +
                    text.toByteArray(Charset.forName("IBM850")) +
                    byteArrayOf(0x1B, 0x64, 0x03)

                // Thermal printers receive data over Bluetooth SPP at a limited rate.
                // Send small chunks and flush between them so long receipts are not
                // truncated after the first few lines by the printer's input buffer.
                var offset = 0
                val chunkSize = 64
                while (offset < payload.size) {
                    val length = minOf(chunkSize, payload.size - offset)
                    output.write(payload, offset, length)
                    output.flush()
                    offset += length
                    if (offset < payload.size) Thread.sleep(30)
                }

                // Allow the printer to finish rendering and feeding paper before disconnect.
                Thread.sleep(1000)
            } catch (error: Exception) {
                failure = error
            } finally {
                try { socket?.outputStream?.flush() } catch (_: Exception) {}
                try { socket?.close() } catch (_: IOException) {}
                // Avoid racing the printer's Bluetooth disconnect/reconnect cycle on repeated prints.
                try { Thread.sleep(300) } catch (_: InterruptedException) { Thread.currentThread().interrupt() }
            }
            if (failure == null) promise.resolve(true)
            else promise.reject("PRINTER_PRINT_FAILED", failure?.message ?: "Gagal mencetak struk", failure)
        }
    }

    override fun invalidate() {
        executor.shutdown()
        super.invalidate()
    }
}
