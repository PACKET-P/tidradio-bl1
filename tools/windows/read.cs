using System; using System.Text; using System.Threading;
using Windows.Devices.Bluetooth; using Windows.Devices.Bluetooth.GenericAttributeProfile; using Windows.Storage.Streams;
public static class R {
  static T W<T>(Windows.Foundation.IAsyncOperation<T> op) { while (op.Status == Windows.Foundation.AsyncStatus.Started) Thread.Sleep(30); return op.GetResults(); }
  static string Show(IBuffer b) {
    var r = DataReader.FromBuffer(b); var a = new byte[b.Length]; r.ReadBytes(a);
    var s = new StringBuilder(); foreach (var c in a) s.Append(c >= 32 && c < 127 ? (char)c : '.');
    return BitConverter.ToString(a) + "  |" + s + "|  (" + a.Length + " bytes)";
  }
  public static void Main(string[] args) {
    var dev = W(BluetoothLEDevice.FromBluetoothAddressAsync(Convert.ToUInt64(args[0], 16)));
    int watch = args.Length > 1 ? int.Parse(args[1]) : 0;
    foreach (var sv in W(dev.GetGattServicesAsync(BluetoothCacheMode.Uncached)).Services) {
      foreach (var c in W(sv.GetCharacteristicsAsync(BluetoothCacheMode.Uncached)).Characteristics) {
        string id = sv.Uuid.ToString().Substring(4,4) + "/" + c.Uuid.ToString().Substring(4,4);
        if ((c.CharacteristicProperties & GattCharacteristicProperties.Read) != 0) {
          var r = W(c.ReadValueAsync(BluetoothCacheMode.Uncached));
          Console.WriteLine(id + "  " + (r.Status == GattCommunicationStatus.Success ? Show(r.Value) : "read " + r.Status));
        }
        if (id == "180f/2a19" && watch > 0) {
          var h = new Windows.Foundation.TypedEventHandler<GattCharacteristic, GattValueChangedEventArgs>((s, e) => Console.WriteLine("  notify " + id + "  " + Show(e.CharacteristicValue)));
          typeof(GattCharacteristic).GetMethod("add_ValueChanged").Invoke(c, new object[]{h});
          Console.WriteLine("subscribe " + id + ": " + W(c.WriteClientCharacteristicConfigurationDescriptorAsync(GattClientCharacteristicConfigurationDescriptorValue.Notify)));
          Thread.Sleep(watch * 1000);
        }
      }
    }
  }
}
