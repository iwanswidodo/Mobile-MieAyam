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
            try {
                val adapter = BluetoothAdapter.getDefaultAdapter()
                    ?: throw IllegalStateException("Bluetooth tidak tersedia")
                if (!adapter.isEnabled) throw IllegalStateException("Bluetooth tidak aktif")
                val device = adapter.getRemoteDevice(address)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                    !reactApplicationContext.checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT).equals(android.content.pm.PackageManager.PERMISSION_GRANTED)
                ) throw SecurityException("Izin BLUETOOTH_CONNECT belum diberikan")

                try {
                    socket = device.createRfcommSocketToServiceRecord(spp)
                    socket.connect()
                } catch (first: Exception) {
                    try { socket?.close() } catch (_: Exception) {}
                    socket = device.createInsecureRfcommSocketToServiceRecord(spp)
                    socket.connect()
                }

                val output = socket.outputStream
                output.write(byteArrayOf(0x1B, 0x40))
                output.write(text.toByteArray(Charset.forName("IBM850")))
                output.write(byteArrayOf(0x1B, 0x64, 0x03))
                output.flush()
                promise.resolve(true)
            } catch (error: Exception) {
                promise.reject("PRINTER_PRINT_FAILED", error.message ?: "Gagal mencetak struk", error)
            } finally {
                try { socket?.close() } catch (_: IOException) {}
            }
        }
    }

    override fun invalidate() {
        executor.shutdown()
        super.invalidate()
    }
}
