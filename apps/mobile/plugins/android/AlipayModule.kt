package com.yiqikan.app.payment

import android.content.pm.PackageManager
import com.alipay.sdk.app.PayTask
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.concurrent.thread

class AlipayModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  private val paying = AtomicBoolean(false)

  override fun getName() = "YiqikanAlipay"

  @Suppress("DEPRECATION")
  private fun walletInstalled(): Boolean = try {
    reactApplicationContext.packageManager.getApplicationInfo("com.eg.android.AlipayGphone", 0).enabled
  } catch (_: PackageManager.NameNotFoundException) {
    false
  }

  @ReactMethod
  fun isInstalled(promise: Promise) {
    promise.resolve(walletInstalled())
  }

  @ReactMethod
  fun pay(orderInfo: String, promise: Promise) {
    val activity = reactApplicationContext.currentActivity
    if (activity == null || activity.isFinishing || activity.isDestroyed) {
      promise.reject("ALIPAY_ACTIVITY_UNAVAILABLE", "请回到异起看后重试")
      return
    }
    if (!walletInstalled()) {
      promise.reject("ALIPAY_NOT_INSTALLED", "请先安装支付宝 App")
      return
    }
    if (orderInfo.isBlank() || orderInfo.length > 8192) {
      promise.reject("ALIPAY_INVALID_ORDER", "支付宝订单信息无效")
      return
    }
    if (!paying.compareAndSet(false, true)) {
      promise.reject("ALIPAY_IN_PROGRESS", "已有一笔支付正在进行")
      return
    }
    thread(name = "yiqikan-alipay") {
      // The SDK result is only a UI hint. VIP is granted by the server.
      val status = try {
        PayTask(activity).payV2(orderInfo, true)["resultStatus"]
      } catch (_: Exception) {
        null
      } finally {
        paying.set(false)
      }
      if (status == null) promise.reject("ALIPAY_UNAVAILABLE", "暂时无法打开支付宝，请重试")
      else promise.resolve(status)
    }
  }
}
