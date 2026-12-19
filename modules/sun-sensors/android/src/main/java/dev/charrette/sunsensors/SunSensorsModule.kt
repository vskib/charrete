package dev.charrette.sunsensors

import android.content.Context
import android.hardware.GeomagneticField
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.hardware.display.DisplayManager
import android.view.Display
import android.view.Surface
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * What the sun overlay needs and no installed library gives: the full rotation matrix (not only a
 * flat-phone heading), the compass accuracy, the magnetic declination and the camera's focal length.
 */
class SunSensorsModule : Module(), SensorEventListener {
  private val context: Context? get() = appContext.reactContext
  private val sensors: SensorManager? get() = context?.getSystemService(Context.SENSOR_SERVICE) as? SensorManager

  private var observed = false
  private var accuracy: Int? = null
  private var field = 0.0
  private var cameraTurn = 90

  override fun definition() = ModuleDefinition {
    Name("SunSensors")
    Events("onOrientation")

    Function("hasCompass") {
      sensors?.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) != null &&
        sensors?.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD) != null
    }

    /** Degrees from true north to magnetic north, east positive, from Android's World Magnetic Model. */
    Function("declination") { lat: Double, lng: Double, time: Double ->
      GeomagneticField(lat.toFloat(), lng.toFloat(), 0f, time.toLong()).declination.toDouble()
    }

    /** Back camera focal length divided by the long side of its 4:3 image, or null if unknown. */
    Function("focalRatio") { focalRatio() }

    OnStartObserving("onOrientation") {
      observed = true
      listen()
    }
    OnStopObserving("onOrientation") {
      observed = false
      sensors?.unregisterListener(this@SunSensorsModule)
    }
    OnActivityEntersBackground { sensors?.unregisterListener(this@SunSensorsModule) }
    OnActivityEntersForeground { if (observed) listen() }
    OnDestroy { sensors?.unregisterListener(this@SunSensorsModule) }
  }

  private fun listen() {
    val manager = sensors ?: return
    manager.unregisterListener(this)
    accuracy = null
    cameraTurn = backCamera()?.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 90
    for (type in listOf(Sensor.TYPE_MAGNETIC_FIELD, Sensor.TYPE_ROTATION_VECTOR)) {
      manager.getDefaultSensor(type)?.let { manager.registerListener(this, it, SensorManager.SENSOR_DELAY_UI) }
    }
  }

  override fun onAccuracyChanged(sensor: Sensor, value: Int) {
    if (sensor.type == Sensor.TYPE_MAGNETIC_FIELD) accuracy = value
  }

  override fun onSensorChanged(event: SensorEvent) {
    if (event.sensor.type == Sensor.TYPE_MAGNETIC_FIELD) {
      accuracy = event.accuracy
      val (x, y, z) = event.values
      field = sqrt((x * x + y * y + z * z).toDouble())
      return
    }
    // Wait for the compass to report, so the overlay is never drawn on an unknown accuracy.
    val known = accuracy ?: return
    val matrix = FloatArray(9)
    // Some phones report more than the 4 values this call accepts.
    SensorManager.getRotationMatrixFromVector(matrix, event.values.copyOf(min(event.values.size, 4)))
    // Tablets and foldables can turn the screen, so describe the screen rather than the device.
    val turn = (context?.getSystemService(Context.DISPLAY_SERVICE) as? DisplayManager)
      ?.getDisplay(Display.DEFAULT_DISPLAY)?.rotation ?: Surface.ROTATION_0
    val (x, y) = when (turn) {
      Surface.ROTATION_90 -> SensorManager.AXIS_Y to SensorManager.AXIS_MINUS_X
      Surface.ROTATION_180 -> SensorManager.AXIS_MINUS_X to SensorManager.AXIS_MINUS_Y
      Surface.ROTATION_270 -> SensorManager.AXIS_MINUS_Y to SensorManager.AXIS_X
      else -> SensorManager.AXIS_X to SensorManager.AXIS_Y
    }
    val screen = FloatArray(9)
    SensorManager.remapCoordinateSystem(matrix, x, y, screen)
    sendEvent(
      "onOrientation",
      mapOf(
        "matrix" to screen.map { it.toDouble() },
        "upright" to ((cameraTurn + turn * 90) % 180 != 0),
        "accuracy" to known,
        "field" to field,
      ),
    )
  }

  private fun backCamera(): CameraCharacteristics? = try {
    (context?.getSystemService(Context.CAMERA_SERVICE) as? CameraManager)?.let { cameras ->
      cameras.cameraIdList.map { cameras.getCameraCharacteristics(it) }
        .firstOrNull { it.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK }
    }
  } catch (e: Exception) {
    null
  }

  private fun focalRatio(): Double? {
    return try {
      val back = backCamera() ?: return null
      val focal = back.get(CameraCharacteristics.LENS_INFO_AVAILABLE_FOCAL_LENGTHS)?.firstOrNull() ?: return null
      val size = back.get(CameraCharacteristics.SENSOR_INFO_PHYSICAL_SIZE) ?: return null
      val pixels = back.get(CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE) ?: return null
      val active = back.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE) ?: return null
      val width = size.width * active.width() / pixels.width
      val height = size.height * active.height() / pixels.height
      // The 4:3 preview uses the largest 4:3 area of the sensor.
      val longSide = min(max(width, height), min(width, height) * 4f / 3f)
      if (focal > 0 && longSide > 0) (focal / longSide).toDouble() else null
    } catch (e: Exception) {
      null
    }
  }
}
