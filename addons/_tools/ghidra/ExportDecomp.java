// Aurora Forge cleanroom analysis helper (lead-owned).
// Exports decompiled functions, a function index and strings from the current program.
// Usage: analyzeHeadless <projdir> <proj> -import <file> -scriptPath <dir> -postScript ExportDecomp.java <outdir>
import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.DecompInterface;
import ghidra.app.decompiler.DecompileResults;
import ghidra.program.model.listing.Function;
import ghidra.program.model.listing.FunctionManager;
import ghidra.program.model.listing.Data;
import ghidra.program.model.listing.DataIterator;
import ghidra.program.model.mem.MemoryBlock;
import java.io.File;
import java.io.FileWriter;
import java.io.PrintWriter;

public class ExportDecomp extends GhidraScript {
    @Override
    public void run() throws Exception {
        String[] args = getScriptArgs();
        String outDirPath = args.length > 0 ? args[0] : ".";
        File outDir = new File(outDirPath);
        outDir.mkdirs();

        DecompInterface ifc = new DecompInterface();
        ifc.toggleCCode(true);
        ifc.toggleSyntaxTree(true);
        ifc.openProgram(currentProgram);

        PrintWriter decomp = new PrintWriter(new FileWriter(new File(outDir, "decompiled.c")));
        PrintWriter index = new PrintWriter(new FileWriter(new File(outDir, "functions.txt")));
        int n = 0;
        FunctionManager fm = currentProgram.getFunctionManager();
        for (Function f : fm.getFunctions(true)) {
            if (monitor.isCancelled()) {
                break;
            }
            index.println(f.getEntryPoint() + "\t" + (f.getBody().getNumAddresses()) + "\t" + f.getName());
            if (f.isThunk() || f.isExternal()) {
                continue;
            }
            DecompileResults r = ifc.decompileFunction(f, 60, monitor);
            if (r != null && r.decompileCompleted() && r.getDecompiledFunction() != null) {
                decomp.println("// ---- " + f.getName() + " @ " + f.getEntryPoint()
                        + " size=" + f.getBody().getNumAddresses());
                decomp.println(r.getDecompiledFunction().getC());
                decomp.println();
                n++;
            }
        }
        index.close();
        decomp.close();

        PrintWriter str = new PrintWriter(new FileWriter(new File(outDir, "strings.txt")));
        DataIterator di = currentProgram.getListing().getDefinedData(true);
        while (di.hasNext()) {
            Data d = di.next();
            if (d == null || d.getValue() == null) {
                continue;
            }
            String v = d.getValue().toString();
            if (v.length() >= 4) {
                str.println(d.getAddress() + "\t" + d.getDataType().getName() + "\t"
                        + v.replace("\n", "\\n").replace("\r", "\\r"));
            }
        }
        str.close();

        PrintWriter mem = new PrintWriter(new FileWriter(new File(outDir, "sections.txt")));
        for (MemoryBlock mb : currentProgram.getMemory().getBlocks()) {
            mem.println(mb.getName() + "\t" + mb.getStart() + "\t" + mb.getEnd()
                    + "\t" + mb.getSize()
                    + "\t" + (mb.isRead() ? "r" : "-") + (mb.isWrite() ? "w" : "-")
                    + (mb.isExecute() ? "x" : "-")
                    + "\tinitialized=" + mb.isInitialized());
        }
        mem.close();
        println("ExportDecomp: wrote " + n + " functions to " + outDir.getAbsolutePath());
    }
}
