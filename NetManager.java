package ua.laptop360.battlecity;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothServerSocket;
import android.bluetooth.BluetoothSocket;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.net.wifi.WifiManager;
import android.os.Build;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.ArrayList;
import java.util.Enumeration;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Транспорт для гри вдвох. Передає між двома телефонами рядки (JSON) двома способами:
 *  - Wi-Fi: хост розсилає UDP-оголошення (broadcast) і слухає TCP-порт; клієнт знаходить хост і підключається.
 *    Працює в одній Wi-Fi мережі або коли один телефон роздає точку доступу.
 *  - Bluetooth: класичний RFCOMM без попереднього спарювання (insecure), пристрої мають бути поруч.
 * Події для JavaScript: status / found / connected / msg / closed / error (див. net.js).
 */
public class NetManager {
    public interface Sink { void event(String type, String a, String b); }

    private static final int PORT_TCP = 39517;
    private static final int PORT_UDP = 39518;
    private static final String MAGIC = "BCUA1";
    private static final UUID BT_UUID = UUID.fromString("7c1d9a52-3b0e-4d6f-9a55-8e5c0bc7a001");
    public static final int REQ_PERM = 4711;

    private final Activity act;
    private final Sink sink;
    private final ExecutorService writer = Executors.newSingleThreadExecutor();
    private final Object lock = new Object();

    private volatile boolean closed = true;
    private volatile OutputStream out;
    private ServerSocket server;
    private BluetoothServerSocket btServer;
    private Socket sock;
    private BluetoothSocket btSock;
    private DatagramSocket beaconSock, scanSock;
    private WifiManager.MulticastLock mcLock;
    private BroadcastReceiver btReceiver;
    private final List<Thread> threads = new ArrayList<Thread>();
    private Runnable pendingAfterPermission;

    public NetManager(Activity act, Sink sink) {
        this.act = act;
        this.sink = sink;
    }

    // ============================================================ публічне API (викликається з JavaScript через міст)
    public void host(final String transport, final String name) {
        begin();
        if ("bt".equals(transport)) withBtPermissions(new Runnable() { public void run() { btHost(name); } });
        else wifiHost(name);
    }

    public void scan(final String transport) {
        begin();
        if ("bt".equals(transport)) withBtPermissions(new Runnable() { public void run() { btScan(); } });
        else wifiScan();
    }

    public void connect(final String transport, final String id) {
        if ("bt".equals(transport)) btConnect(id); else wifiConnect(id);
    }

    public void send(final String line) {
        final OutputStream o = out;
        if (o == null) return;
        writer.execute(new Runnable() {
            public void run() {
                try {
                    synchronized (o) { o.write((line + "\n").getBytes("UTF-8")); o.flush(); }
                } catch (IOException e) {
                    lost("write: " + e.getMessage());
                }
            }
        });
    }

    public void close() {
        synchronized (lock) {
            closed = true;
            out = null;
            closeQuietly(server); server = null;
            closeQuietly(btServer); btServer = null;
            closeQuietly(sock); sock = null;
            closeQuietly(btSock); btSock = null;
            if (beaconSock != null) { beaconSock.close(); beaconSock = null; }
            if (scanSock != null) { scanSock.close(); scanSock = null; }
            if (mcLock != null && mcLock.isHeld()) { try { mcLock.release(); } catch (Exception ignored) { } }
            mcLock = null;
            if (btReceiver != null) { try { act.unregisterReceiver(btReceiver); } catch (Exception ignored) { } btReceiver = null; }
            try { BluetoothAdapter a = BluetoothAdapter.getDefaultAdapter(); if (a != null && a.isDiscovering()) a.cancelDiscovery(); } catch (Exception ignored) { }
            for (Thread t : threads) t.interrupt();
            threads.clear();
        }
    }

    public void destroy() {
        close();
        writer.shutdownNow();
    }

    /** Викликається з Activity після діалогу дозволів. */
    public void onPermissionResult(int[] results) {
        boolean ok = results.length > 0;
        for (int r : results) if (r != PackageManager.PERMISSION_GRANTED) ok = false;
        Runnable r = pendingAfterPermission;
        pendingAfterPermission = null;
        if (ok && r != null) r.run();
        else sink.event("error", "Немає дозволу на Bluetooth", "");
    }

    // ============================================================ загальне
    private void begin() {
        close();
        synchronized (lock) { closed = false; }
    }

    private void closeQuietly(java.io.Closeable c) {
        if (c != null) { try { c.close(); } catch (Exception ignored) { } }
    }

    private Thread start(Runnable r, String name) {
        Thread t = new Thread(r, name);
        t.setDaemon(true);
        synchronized (lock) { threads.add(t); }
        t.start();
        return t;
    }

    private void status(String s) { sink.event("status", s, ""); }

    private void lost(String why) {
        boolean was;
        synchronized (lock) { was = !closed && out != null; }
        if (was) {
            synchronized (lock) { out = null; }
            sink.event("closed", why, "");
        }
    }

    /** Підключення встановлено: далі лише читаємо рядки та шлемо події. */
    private void attach(final InputStream in, OutputStream os, String peerName) {
        out = os;
        sink.event("connected", peerName, "");
        start(new Runnable() {
            public void run() {
                try {
                    BufferedReader br = new BufferedReader(new InputStreamReader(in, "UTF-8"), 16384);
                    String line;
                    while (!closed && (line = br.readLine()) != null) sink.event("msg", line, "");
                } catch (IOException ignored) {
                }
                lost("closed");
            }
        }, "net-read");
    }

    // ============================================================ Wi-Fi
    private void wifiHost(final String name) {
        status("");
        start(new Runnable() {
            public void run() {
                try {
                    ServerSocket ss = new ServerSocket();
                    ss.setReuseAddress(true);
                    ss.bind(new InetSocketAddress(PORT_TCP));
                    synchronized (lock) { server = ss; }
                    startBeacon(name);
                    Socket s = ss.accept();
                    closeBeacon();
                    s.setTcpNoDelay(true);
                    synchronized (lock) { sock = s; }
                    attach(s.getInputStream(), s.getOutputStream(), s.getInetAddress().getHostAddress());
                } catch (IOException e) {
                    if (!closed) sink.event("error", "Wi-Fi: " + e.getMessage(), "");
                }
            }
        }, "net-wifi-host");
    }

    private void startBeacon(final String name) {
        start(new Runnable() {
            public void run() {
                DatagramSocket ds = null;
                try {
                    ds = new DatagramSocket();
                    ds.setBroadcast(true);
                    synchronized (lock) { beaconSock = ds; }
                    byte[] data = (MAGIC + "|" + name.replace('|', ' ') + "|" + PORT_TCP).getBytes("UTF-8");
                    while (!closed && !Thread.currentThread().isInterrupted()) {
                        for (InetAddress a : broadcastAddresses()) {
                            try { ds.send(new DatagramPacket(data, data.length, a, PORT_UDP)); } catch (IOException ignored) { }
                        }
                        Thread.sleep(1000);
                    }
                } catch (Exception ignored) {
                } finally {
                    if (ds != null) ds.close();
                }
            }
        }, "net-beacon");
    }

    private void closeBeacon() {
        synchronized (lock) { if (beaconSock != null) { beaconSock.close(); beaconSock = null; } }
    }

    private List<InetAddress> broadcastAddresses() {
        List<InetAddress> l = new ArrayList<InetAddress>();
        try {
            l.add(InetAddress.getByName("255.255.255.255"));
            Enumeration<NetworkInterface> en = NetworkInterface.getNetworkInterfaces();
            while (en != null && en.hasMoreElements()) {
                NetworkInterface ni = en.nextElement();
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress b = ia.getBroadcast();
                    if (b != null) l.add(b);
                }
            }
        } catch (Exception ignored) {
        }
        return l;
    }

    private void wifiScan() {
        status("");
        try {
            WifiManager wm = (WifiManager) act.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm != null) { mcLock = wm.createMulticastLock("bcua"); mcLock.setReferenceCounted(false); mcLock.acquire(); }
        } catch (Exception ignored) {
        }
        start(new Runnable() {
            public void run() {
                try {
                    DatagramSocket ds = new DatagramSocket(null);
                    ds.setReuseAddress(true);
                    ds.bind(new InetSocketAddress(PORT_UDP));
                    synchronized (lock) { scanSock = ds; }
                    byte[] buf = new byte[512];
                    while (!closed) {
                        DatagramPacket p = new DatagramPacket(buf, buf.length);
                        ds.receive(p);
                        String msg = new String(p.getData(), 0, p.getLength(), "UTF-8");
                        String[] f = msg.split("\\|");
                        if (f.length >= 3 && MAGIC.equals(f[0])) {
                            JSONObject o = new JSONObject();
                            o.put("id", p.getAddress().getHostAddress() + ":" + f[2]);
                            o.put("name", f[1]);
                            o.put("transport", "wifi");
                            sink.event("found", o.toString(), "");
                        }
                    }
                } catch (Exception e) {
                    if (!closed) sink.event("error", "Wi-Fi: " + e.getMessage(), "");
                }
            }
        }, "net-wifi-scan");
    }

    private void wifiConnect(final String id) {
        status("");
        start(new Runnable() {
            public void run() {
                try {
                    int i = id.lastIndexOf(':');
                    String ip = id.substring(0, i);
                    int port = Integer.parseInt(id.substring(i + 1));
                    Socket s = new Socket();
                    s.connect(new InetSocketAddress(ip, port), 5000);
                    s.setTcpNoDelay(true);
                    synchronized (lock) { sock = s; }
                    closeScanOnly();
                    attach(s.getInputStream(), s.getOutputStream(), ip);
                } catch (Exception e) {
                    if (!closed) sink.event("error", "Wi-Fi: " + e.getMessage(), "");
                }
            }
        }, "net-wifi-connect");
    }

    private void closeScanOnly() {
        synchronized (lock) { if (scanSock != null) { scanSock.close(); scanSock = null; } }
    }

    // ============================================================ Bluetooth
    private boolean needsRuntimePermissions() { return Build.VERSION.SDK_INT >= 23; }

    private String[] btPermissions() {
        if (Build.VERSION.SDK_INT >= 31) {
            return new String[]{ "android.permission.BLUETOOTH_CONNECT", "android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_ADVERTISE" };
        }
        return new String[]{ Manifest.permission.ACCESS_FINE_LOCATION };
    }

    private void withBtPermissions(Runnable r) {
        if (!needsRuntimePermissions()) { r.run(); return; }
        List<String> missing = new ArrayList<String>();
        for (String p : btPermissions()) if (act.checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) missing.add(p);
        if (missing.isEmpty()) { r.run(); return; }
        pendingAfterPermission = r;
        act.requestPermissions(missing.toArray(new String[missing.size()]), REQ_PERM);
    }

    private BluetoothAdapter adapterOrError() {
        BluetoothAdapter a = BluetoothAdapter.getDefaultAdapter();
        if (a == null) { sink.event("error", "Bluetooth недоступний на цьому пристрої", ""); return null; }
        if (!a.isEnabled()) { sink.event("error", "Увімкніть Bluetooth і повторіть", ""); return null; }
        return a;
    }

    private void btHost(final String name) {
        final BluetoothAdapter a = adapterOrError();
        if (a == null) return;
        try {   // робимо телефон видимим для сусідніх пристроїв на 5 хвилин
            Intent i = new Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE);
            i.putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, 300);
            act.startActivity(i);
        } catch (Exception ignored) {
        }
        start(new Runnable() {
            public void run() {
                try {
                    BluetoothServerSocket ss = a.listenUsingInsecureRfcommWithServiceRecord("BattleCityUA", BT_UUID);
                    synchronized (lock) { btServer = ss; }
                    BluetoothSocket s = ss.accept();
                    closeQuietly(ss);
                    synchronized (lock) { btSock = s; btServer = null; }
                    String peer = "Bluetooth";
                    try { peer = s.getRemoteDevice().getName(); } catch (Exception ignored) { }
                    attach(s.getInputStream(), s.getOutputStream(), peer == null ? "Bluetooth" : peer);
                } catch (IOException e) {
                    if (!closed) sink.event("error", "Bluetooth: " + e.getMessage(), "");
                }
            }
        }, "net-bt-host");
    }

    private boolean likelyPhone(BluetoothDevice d) {
        try {
            BluetoothClass c = d.getBluetoothClass();
            if (c == null) return true;
            int major = c.getMajorDeviceClass();
            return major == BluetoothClass.Device.Major.PHONE || major == BluetoothClass.Device.Major.COMPUTER || major == BluetoothClass.Device.Major.UNCATEGORIZED;
        } catch (Exception e) {
            return true;
        }
    }

    private void foundBt(BluetoothDevice d) {
        if (!likelyPhone(d)) return;
        try {
            JSONObject o = new JSONObject();
            String n = d.getName();
            o.put("id", d.getAddress());
            o.put("name", n == null ? d.getAddress() : n);
            o.put("transport", "bt");
            sink.event("found", o.toString(), "");
        } catch (Exception ignored) {
        }
    }

    private void btScan() {
        BluetoothAdapter a = adapterOrError();
        if (a == null) return;
        try {
            Set<BluetoothDevice> bonded = a.getBondedDevices();
            if (bonded != null) for (BluetoothDevice d : bonded) foundBt(d);
        } catch (Exception ignored) {
        }
        btReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) {
                if (BluetoothDevice.ACTION_FOUND.equals(i.getAction())) {
                    BluetoothDevice d = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                    if (d != null) foundBt(d);
                }
            }
        };
        act.registerReceiver(btReceiver, new IntentFilter(BluetoothDevice.ACTION_FOUND));
        if (!a.startDiscovery()) sink.event("error", "Не вдалося почати пошук Bluetooth (увімкніть геолокацію)", "");
    }

    private void btConnect(final String address) {
        final BluetoothAdapter a = BluetoothAdapter.getDefaultAdapter();
        if (a == null) { sink.event("error", "Bluetooth недоступний", ""); return; }
        start(new Runnable() {
            public void run() {
                try {
                    try { a.cancelDiscovery(); } catch (Exception ignored) { }
                    BluetoothDevice d = a.getRemoteDevice(address);
                    BluetoothSocket s = d.createInsecureRfcommSocketToServiceRecord(BT_UUID);
                    s.connect();
                    synchronized (lock) { btSock = s; }
                    String peer = address;
                    try { if (d.getName() != null) peer = d.getName(); } catch (Exception ignored) { }
                    attach(s.getInputStream(), s.getOutputStream(), peer);
                } catch (Exception e) {
                    if (!closed) sink.event("error", "Bluetooth: " + e.getMessage() + " (на іншому телефоні має бути «Створити гру · Bluetooth»)", "");
                }
            }
        }, "net-bt-connect");
    }
}
