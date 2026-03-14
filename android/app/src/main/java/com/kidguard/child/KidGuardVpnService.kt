package com.kidguard.child

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Intent
import android.content.pm.ServiceInfo
import android.net.VpnService
import android.os.Build
import android.os.ParcelFileDescriptor
import java.io.FileInputStream
import java.nio.ByteBuffer

/**
 * Null-VPN that blocks internet for the entire device OR for specific apps.
 *
 * MODE_BLOCK_ALL:
 *   No addAllowedApplication() calls → every app's traffic routes through the
 *   null tunnel → complete internet blackout (WiFi + mobile data).
 *   KidGuard itself is always exempted so it can receive the "unblock" command.
 *
 * MODE_BLOCK_APPS:
 *   Only the listed packages are routed through the null tunnel.
 *   All other apps bypass the VPN and work normally.
 */
class KidGuardVpnService : VpnService() {

    companion object {
        const val ACTION_START      = "com.kidguard.child.START_VPN"
        const val ACTION_BLOCK_ALL  = "com.kidguard.child.BLOCK_ALL"
        const val ACTION_STOP       = "com.kidguard.child.STOP_VPN"
        const val EXTRA_PACKAGES    = "blocked_packages"
        const val NOTIF_CHANNEL     = "kidguard_vpn"
        const val NOTIF_ID          = 9001

        // KidGuard own package — always exempt so the app can call the server
        const val OWN_PACKAGE = "com.kidguard.child"

        @Volatile var isRunning  = false
            private set
        @Volatile var blockingAll = false
            private set
    }

    private var vpnInterface: ParcelFileDescriptor? = null
    private var readerThread: Thread? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP      -> { stopVpn(); stopSelf(); return START_NOT_STICKY }
            ACTION_BLOCK_ALL -> startVpn(emptyList(), blockAll = true)
            ACTION_START     -> {
                val pkgs = intent.getStringArrayListExtra(EXTRA_PACKAGES) ?: arrayListOf()
                startVpn(pkgs, blockAll = false)
            }
        }
        return START_STICKY
    }

    private fun startVpn(blockedPackages: List<String>, blockAll: Boolean) {
        stopVpn()

        // Nothing to block → don't start
        if (!blockAll && blockedPackages.isEmpty()) {
            isRunning = false; blockingAll = false; stopSelf(); return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, buildNotification(blockAll), ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, buildNotification(blockAll))
        }

        val builder = Builder()
            .setSession("KidGuard")
            .addAddress("10.99.0.1", 32)
            .addRoute("0.0.0.0", 0)   // capture all IPv4
            .addRoute("::", 0)         // capture all IPv6
            .setBlocking(false)
            .setMtu(1500)

        if (blockAll) {
            // Block ALL apps except KidGuard itself
            try { builder.addDisallowedApplication(OWN_PACKAGE) } catch (_: Exception) {}
        } else {
            // Block only the listed apps
            var anyAdded = false
            for (pkg in blockedPackages) {
                try { builder.addAllowedApplication(pkg); anyAdded = true }
                catch (_: Exception) { /* app not installed */ }
            }
            if (!anyAdded) { stopSelf(); return }
        }

        vpnInterface = builder.establish() ?: run { stopSelf(); return }
        isRunning   = true
        blockingAll = blockAll

        // Drain and discard all packets — no traffic is forwarded
        readerThread = Thread {
            val buf = ByteBuffer.allocate(32768)
            val fd  = FileInputStream(vpnInterface!!.fileDescriptor)
            while (isRunning) {
                try {
                    val n = fd.read(buf.array())
                    if (n > 0) buf.clear()
                } catch (_: Exception) { break }
            }
        }.also { it.isDaemon = true; it.start() }
    }

    private fun stopVpn() {
        isRunning   = false
        blockingAll = false
        readerThread?.interrupt(); readerThread = null
        try { vpnInterface?.close() } catch (_: Exception) {}
        vpnInterface = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) stopForeground(STOP_FOREGROUND_REMOVE)
    }

    private fun buildNotification(blockAll: Boolean): Notification {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            nm.createNotificationChannel(
                NotificationChannel(NOTIF_CHANNEL, "KidGuard protection", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val title = if (blockAll) "Internet blocked" else "KidGuard active"
        val body  = if (blockAll) "All internet is blocked by your parent" else "App internet restrictions are enforced"

        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, NOTIF_CHANNEL)
                .setSmallIcon(android.R.drawable.ic_lock_lock)
                .setContentTitle(title).setContentText(body)
                .setOngoing(true)
                .build()
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
                .setSmallIcon(android.R.drawable.ic_lock_lock)
                .setContentTitle(title).setContentText(body)
                .setOngoing(true)
                .build()
        }
    }

    override fun onDestroy() { stopVpn(); super.onDestroy() }
}
