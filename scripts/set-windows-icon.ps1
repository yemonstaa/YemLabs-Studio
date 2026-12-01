param([Parameter(Mandatory=$true)][string]$Executable,[Parameter(Mandatory=$true)][string]$Icon)
$ErrorActionPreference = 'Stop'
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.IO;
public static class StudioIconResource {
 [UnmanagedFunctionPointer(CallingConvention.Winapi)] public delegate bool EnumNames(IntPtr module, IntPtr type, IntPtr name, IntPtr param);
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr LoadLibraryEx(string f,IntPtr h,uint flags);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool FreeLibrary(IntPtr h);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool EnumResourceNames(IntPtr h,IntPtr type,EnumNames cb,IntPtr p);
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr FindResource(IntPtr h,IntPtr n,IntPtr t);
 [DllImport("kernel32.dll",SetLastError=true)] static extern uint SizeofResource(IntPtr h,IntPtr r);
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr LoadResource(IntPtr h,IntPtr r);
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr LockResource(IntPtr r);
 [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr BeginUpdateResource(string f,bool del);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool UpdateResource(IntPtr h,IntPtr t,IntPtr n,ushort lang,byte[] d,uint size);
 [DllImport("kernel32.dll",SetLastError=true)] static extern bool EndUpdateResource(IntPtr h,bool discard);
 static IntPtr ID(ushort i){return new IntPtr(i);}
 static IntPtr NamePtr(object n){return n is ushort ? ID((ushort)n) : Marshal.StringToHGlobalUni((string)n);}
 public static void Patch(string exe,string ico){
  byte[] b=File.ReadAllBytes(ico); if(b.Length<22||BitConverter.ToUInt16(b,2)!=1)throw new Exception("Invalid icon file");
  ushort count=BitConverter.ToUInt16(b,4); var ids=new List<object>(); var groups=new List<object>();
  IntPtr m=LoadLibraryEx(exe,IntPtr.Zero,0x22); if(m==IntPtr.Zero)throw new Exception("Cannot inspect app executable");
  EnumNames cb=(mod,type,name,param)=>{groups.Add(name.ToInt64()==0? (object)Marshal.PtrToStringUni(name): (object)(ushort)(name.ToInt64()&0xffff));return true;};
  try{if(!EnumResourceNames(m,ID(14),cb,IntPtr.Zero))throw new Exception("No icon group found in app executable");}finally{FreeLibrary(m);}
  if(groups.Count==0) throw new Exception("No app icon group exists");
  IntPtr update=BeginUpdateResource(exe,false);if(update==IntPtr.Zero)throw new Exception("Cannot open app executable for icon update");bool committed=false;
  try{
   for(int i=0;i<count;i++){
    int p=6+i*16;uint len=BitConverter.ToUInt32(b,p+8),off=BitConverter.ToUInt32(b,p+12);ushort rid=(ushort)(50000+i);ids.Add(rid);
    byte[] data=new byte[len];Buffer.BlockCopy(b,(int)off,data,0,(int)len);IntPtr n=ID(rid);
    if(!UpdateResource(update,ID(3),n,0,data,(uint)data.Length))throw new Exception("Cannot replace app icon image");
   }
   foreach(object group in groups){byte[] g=new byte[6+count*14];Buffer.BlockCopy(b,0,g,0,6);
    for(int i=0;i<count;i++){int src=6+i*16,dst=6+i*14;Buffer.BlockCopy(b,src,g,dst,12);Buffer.BlockCopy(BitConverter.GetBytes((ushort)ids[i]),0,g,dst+12,2);}
    IntPtr n=NamePtr(group);try{if(!UpdateResource(update,ID(14),n,0,g,(uint)g.Length))throw new Exception("Cannot replace app icon group");}finally{if(group is string)Marshal.FreeHGlobal(n);}
   }
   if(!EndUpdateResource(update,false))throw new Exception("Windows could not save the new app icon");committed=true;
  }finally{if(!committed)EndUpdateResource(update,true);}
 }
}
'@
[StudioIconResource]::Patch((Resolve-Path -LiteralPath $Executable).Path,(Resolve-Path -LiteralPath $Icon).Path)
