import struct
b = open(r"C:\nt100-codebasemain\.local\addons-analysis\bloodoverhaul-0-15-0-test\blood-cak-extract\YukesShaders\model\yCh_head.ysh","rb").read()
n, off = struct.unpack_from("<II", b, 0)
print("count", n, "tableOff", hex(off))
# technique names are NUL-separated at off..? print first 400 bytes ascii
seg = b[off:off+600]
print(seg[:400].decode("latin1").replace("\x00"," | "))
