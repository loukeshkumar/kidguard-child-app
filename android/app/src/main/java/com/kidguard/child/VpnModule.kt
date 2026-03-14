package com.kidguard.child

import android.app.Activity
import android.content.Intent
import android.net.VpnService
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

/**
 * React Native native module that lets JS start/stop the KidGuard VPN service.
 *
 * Usage from JS:
 *   import { NativeModules } from 'react-native';
 *   const { KidGuardVpn } = NativeModules;
 *
 *   await KidGuardVpn.requestPermission()   // returns true if already granted
 *   await KidGuardVpn.startBlocking(['com.facebook.katana'])
 *   await KidGuardVpn.stopBlocking()
 *   const running = await KidGuardVpn.isRunning()
 */
class VpnModule(private val ctx: ReactApplicationContext)
    : ReactContextBaseJavaModule(ctx), ActivityEventListener {

    private val VPN_REQ_CODE = 7468
    private var permissionPromise: Promise? = null

    init { ctx.addActivityEventListener(this) }

    override fun getName() = "KidGuardVpn"

    /**
     * Request Android VPN permission. Resolves true if permission is already
     * granted or the user accepts, false if denied.
     */
    @ReactMethod
    fun requestPermission(promise: Promise) {
        val intent = VpnService.prepare(ctx)
        if (intent == null) {
            // Permission already granted
            promise.resolve(true)
            return
        }
        val activity = currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "No foreground activity to request VPN permission")
            return
        }
        permissionPromise = promise
        activity.startActivityForResult(intent, VPN_REQ_CODE)
    }

    /** Start blocking the listed package names. */
    @ReactMethod
    fun startBlocking(packages: ReadableArray, promise: Promise) {
        val list = ArrayList<String>()
        for (i in 0 until packages.size()) list.add(packages.getString(i))

        val intent = Intent(ctx, KidGuardVpnService::class.java).apply {
            action = KidGuardVpnService.ACTION_START
            putStringArrayListExtra(KidGuardVpnService.EXTRA_PACKAGES, list)
        }
        ctx.startService(intent)
        promise.resolve(true)
    }

    /** Stop all VPN-based blocking. */
    @ReactMethod
    fun stopBlocking(promise: Promise) {
        val intent = Intent(ctx, KidGuardVpnService::class.java).apply {
            action = KidGuardVpnService.ACTION_STOP
        }
        ctx.startService(intent)
        promise.resolve(true)
    }

    /** Block ALL internet on the device (WiFi + mobile data). KidGuard app itself stays online. */
    @ReactMethod
    fun blockAllInternet(promise: Promise) {
        val intent = Intent(ctx, KidGuardVpnService::class.java).apply {
            action = KidGuardVpnService.ACTION_BLOCK_ALL
        }
        ctx.startService(intent)
        promise.resolve(true)
    }

    /** Returns true if the VPN service is currently active. */
    @ReactMethod
    fun isRunning(promise: Promise) {
        promise.resolve(KidGuardVpnService.isRunning)
    }

    /** Returns true if currently blocking ALL internet (not just specific apps). */
    @ReactMethod
    fun isBlockingAll(promise: Promise) {
        promise.resolve(KidGuardVpnService.blockingAll)
    }

    // ── ActivityEventListener ──────────────────────────────────────────────────

    override fun onActivityResult(activity: Activity?, requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == VPN_REQ_CODE) {
            permissionPromise?.resolve(resultCode == Activity.RESULT_OK)
            permissionPromise = null
        }
    }

    override fun onNewIntent(intent: Intent?) {}
}
