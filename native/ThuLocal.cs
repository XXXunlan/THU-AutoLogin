using System;
using System.IO;
using System.Text;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using System.Collections.Generic;

class ThuLocal {
  static readonly JavaScriptSerializer json = new JavaScriptSerializer();
  static readonly byte[] entropy = Encoding.UTF8.GetBytes("thu.sso.id.tsinghua.edu.cn.v1");
  static object ProcessMessage(Dictionary<string,string> data) {
    string op = data["op"];
    if(op=="ping") return new {ok=true};
    if(op=="seal") {
      string user=data["user"], password=data["password"];
      if(String.IsNullOrWhiteSpace(user)||String.IsNullOrEmpty(password)||user.Length>128||password.Length>512) throw new Exception();
      byte[] plain=Encoding.UTF8.GetBytes(json.Serialize(new {user,password}));
      try {
        return new {blob=Convert.ToBase64String(ProtectedData.Protect(plain,entropy,DataProtectionScope.CurrentUser))};
      } finally { Array.Clear(plain,0,plain.Length); }
    }
    if(op=="open") {
      byte[] plain=ProtectedData.Unprotect(Convert.FromBase64String(data["blob"]),entropy,DataProtectionScope.CurrentUser);
      try {
        var value=json.Deserialize<Dictionary<string,string>>(Encoding.UTF8.GetString(plain));
        return new {user=value["user"], password=value["password"]};
      } finally { Array.Clear(plain,0,plain.Length); }
    }
    throw new Exception();
  }
  static void Main(string[] args) {
    if(args.Length<1 || args[0]!=Allowed.Origin) return;
    object reply;
    try {
      var reader=new BinaryReader(Console.OpenStandardInput());
      int length=reader.ReadInt32();
      if(length<=0||length>16384)return;
      byte[] bytes=reader.ReadBytes(length);
      if(bytes.Length!=length)return;
      reply=ProcessMessage(json.Deserialize<Dictionary<string,string>>(Encoding.UTF8.GetString(bytes)));
    } catch { reply=new {error=true}; }
    var writer=new BinaryWriter(Console.OpenStandardOutput());
    byte[] output=Encoding.UTF8.GetBytes(json.Serialize(reply));
    writer.Write(output.Length);writer.Write(output);writer.Flush();
  }
}
