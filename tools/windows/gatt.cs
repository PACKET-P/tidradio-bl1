using System; using System.Threading.Tasks;
using Windows.Devices.Bluetooth; using Windows.Devices.Bluetooth.GenericAttributeProfile;
public static class G {
  static T W<T>(Windows.Foundation.IAsyncOperation<T> op) { while (op.Status == Windows.Foundation.AsyncStatus.Started) System.Threading.Thread.Sleep(50); return op.GetResults(); }
  public static void Main(string[] args) {
    ulong addr = Convert.ToUInt64(args[0], 16);
    var dev = W(BluetoothLEDevice.FromBluetoothAddressAsync(addr));
    if (dev == null) { Console.WriteLine("device null"); return; }
    Console.WriteLine("name=" + dev.Name + " status=" + dev.ConnectionStatus);
    var r = W(dev.GetGattServicesAsync(BluetoothCacheMode.Uncached));
    Console.WriteLine("services status=" + r.Status);
    foreach (var s in r.Services) {
      Console.WriteLine("SERVICE " + s.Uuid);
      var c = W(s.GetCharacteristicsAsync(BluetoothCacheMode.Uncached));
      foreach (var ch in c.Characteristics) Console.WriteLine("   CHAR " + ch.Uuid + " props=" + ch.CharacteristicProperties);
    }
  }
}
