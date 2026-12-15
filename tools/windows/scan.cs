using System; using System.Collections.Generic; using System.Threading;
using Windows.Devices.Bluetooth.Advertisement;
public static class P {
  public static void Main() {
    var w = new BluetoothLEAdvertisementWatcher(); w.ScanningMode = BluetoothLEScanningMode.Active;
    var seen = new HashSet<string>(); var lk = new object();
    var h = new Windows.Foundation.TypedEventHandler<BluetoothLEAdvertisementWatcher, BluetoothLEAdvertisementReceivedEventArgs>((s, a) => {
      string mac = a.BluetoothAddress.ToString("X12"); string name = a.Advertisement.LocalName;
      var u = new List<string>(); foreach (var g in a.Advertisement.ServiceUuids) u.Add(g.ToString());
      string key = mac + "|" + name;
      lock (lk) { if (seen.Add(key)) Console.WriteLine(mac + " rssi=" + a.RawSignalStrengthInDBm + " name='" + name + "' uuids=" + string.Join(",", u)); }
    });
    typeof(BluetoothLEAdvertisementWatcher).GetMethod("add_Received").Invoke(w, new object[]{h});
    w.Start(); Thread.Sleep(20000); w.Stop();
  }
}
