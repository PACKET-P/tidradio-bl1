using System; using System.Text; using System.Threading;
using Windows.Devices.Bluetooth; using Windows.Devices.Bluetooth.GenericAttributeProfile; using Windows.Storage.Streams;
public static class A {
  static T W<T>(Windows.Foundation.IAsyncOperation<T> op) { while (op.Status == Windows.Foundation.AsyncStatus.Started) Thread.Sleep(30); return op.GetResults(); }
  public static void Main(string[] args) {
    ulong addr = Convert.ToUInt64(args[0], 16);
    var dev = W(BluetoothLEDevice.FromBluetoothAddressAsync(addr));
    var map = new System.Collections.Generic.Dictionary<string, GattCharacteristic>();
    foreach (var svId in new[]{"0000ff00-0000-1000-8000-00805f9b34fb","0000ae00-0000-1000-8000-00805f9b34fb"}) {
      var sv = W(dev.GetGattServicesForUuidAsync(new Guid(svId))).Services[0];
      foreach (var c in W(sv.GetCharacteristicsAsync(BluetoothCacheMode.Uncached)).Characteristics) map[c.Uuid.ToString().Substring(4,4)] = c;
    }
    foreach (var id in new[]{"ff21","ff01","ae02"}) {
      var ch = map[id]; var tag = id;
      var h = new Windows.Foundation.TypedEventHandler<GattCharacteristic, GattValueChangedEventArgs>((s, e) => {
        var r = DataReader.FromBuffer(e.CharacteristicValue); var b = new byte[e.CharacteristicValue.Length]; r.ReadBytes(b);
        Console.WriteLine("  <- [" + tag + "] " + BitConverter.ToString(b) + "  |" + Encoding.ASCII.GetString(b).Replace("\r","\\r").Replace("\n","\\n") + "|");
      });
      typeof(GattCharacteristic).GetMethod("add_ValueChanged").Invoke(ch, new object[]{h});
      Console.WriteLine("notify " + tag + ": " + W(ch.WriteClientCharacteristicConfigurationDescriptorAsync(GattClientCharacteristicConfigurationDescriptorValue.Notify)));
    }
    Thread.Sleep(1200);
    for (int i = 1; i < args.Length; i++) {
      int eq = args[i].IndexOf('='); string wid = args[i].Substring(0, eq); string cmd = args[i].Substring(eq+1).Replace("\\r","\r").Replace("\\n","\n");
      var wch = map[wid];
      var w = new DataWriter(); w.WriteBytes(Encoding.ASCII.GetBytes(cmd));
      Console.WriteLine("-> " + args[i]);
      Console.WriteLine("   write: " + W(wch.WriteValueAsync(w.DetachBuffer(), GattWriteOption.WriteWithResponse)));
      Thread.Sleep(1500);
    }
  }
}
