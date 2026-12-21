// api-statements-map (viafrei-web#63, run by ../api-statements-gen.ts): for each route register function of the API's httpapi package, the statement names (of a given list,
// the ops read's) reachable from it: string constants in every function it reaches (call graph: CHA refined by
// VTA, plus function values taken) and in the initialisers of every package variable those functions read.
// A constant matches a name exactly, as a format string (%02d and the like), or as base + suffix when both are
// constants of the same function. Over-approximates: a statement a branch never takes is still listed.
// Prints, per root, its names, and as "$prepared" every given name the module states anywhere (the statements it prepares).
// Usage: go run . <api dir> <names.json> <root>...
package main

import (
	"encoding/json"
	"fmt"
	"go/constant"
	"os"
	"regexp"
	"sort"
	"strings"

	"golang.org/x/tools/go/callgraph/cha"
	"golang.org/x/tools/go/callgraph/vta"
	"golang.org/x/tools/go/packages"
	"golang.org/x/tools/go/ssa"
	"golang.org/x/tools/go/ssa/ssautil"
)

const module = "github.com/mavrovde/viafrei-api/"

func inModule(f *ssa.Function) bool {
	for _, g := range []*ssa.Function{f, f.Origin()} {
		if g != nil && g.Pkg != nil && strings.HasPrefix(g.Pkg.Pkg.Path(), module) {
			return true
		}
	}
	return false
}

func main() {
	dir, namesFile, roots := os.Args[1], os.Args[2], os.Args[3:]
	var names []string
	raw, err := os.ReadFile(namesFile)
	if err != nil {
		panic(err)
	}
	if err := json.Unmarshal(raw, &names); err != nil {
		panic(err)
	}
	known := map[string]bool{}
	for _, n := range names {
		known[n] = true
	}
	pkgs, err := packages.Load(&packages.Config{Mode: packages.LoadAllSyntax, Dir: dir}, "./...")
	if err != nil {
		panic(err)
	}
	prog, _ := ssautil.AllPackages(pkgs, ssa.InstantiateGenerics)
	prog.Build()
	all := ssautil.AllFunctions(prog)
	// VTA, and CHA where VTA resolves a call site to nothing (a value VTA lost, e.g. an interface set in wiring)
	chaG := cha.CallGraph(prog)
	cg := vta.CallGraph(all, chaG)
	chaSites := map[ssa.CallInstruction][]*ssa.Function{}
	for _, n := range chaG.Nodes {
		for _, e := range n.Out {
			chaSites[e.Site] = append(chaSites[e.Site], e.Callee.Func)
		}
	}

	// match the constants of one function (or one initialiser) against the names
	match := func(consts map[string]bool, out map[string]bool) {
		for c := range consts {
			if known[c] {
				out[c] = true
			}
			// a stem a name is built on at run time ("api_nearby_need_" + need)
			if strings.HasPrefix(c, "api_") && strings.HasSuffix(c, "_") && len(c) >= 10 {
				for _, n := range names {
					if strings.HasPrefix(n, c) {
						out[n] = true
					}
				}
			}
			if strings.Contains(c, "%") && strings.HasPrefix(c, "api_") {
				re := regexp.MustCompile("^" + regexp.MustCompile(`%[0-9]*[dsv]`).ReplaceAllString(regexp.QuoteMeta(c), `[0-9A-Za-z_]+`) + "$")
				for _, n := range names {
					if re.MatchString(n) {
						out[n] = true
					}
				}
			}
		}
		for a := range consts {
			if !strings.HasPrefix(a, "api_") {
				continue
			}
			for b := range consts {
				if known[a+b] {
					out[a+b] = true
				}
			}
		}
	}
	constsOf := func(f *ssa.Function) map[string]bool {
		out := map[string]bool{}
		for _, b := range f.Blocks {
			for _, ins := range b.Instrs {
				for _, op := range ins.Operands(nil) {
					if op == nil || *op == nil {
						continue
					}
					if k, ok := (*op).(*ssa.Const); ok && k.Value != nil && k.Value.Kind() == constant.String {
						out[constant.StringVal(k.Value)] = true
					}
				}
			}
		}
		return out
	}

	// a package variable's initialiser: the init function's stores into it, as values: constants, functions called,
	// variables read
	type initOf struct {
		consts map[string]bool
		funcs  []*ssa.Function
		vars   []*ssa.Global
	}
	inits := map[*ssa.Global]*initOf{}
	for _, p := range prog.AllPackages() {
		if !strings.HasPrefix(p.Pkg.Path(), module) {
			continue
		}
		initFn := p.Func("init")
		if initFn == nil {
			continue
		}
		for _, b := range initFn.Blocks {
			for _, ins := range b.Instrs {
				st, ok := ins.(*ssa.Store)
				if !ok {
					continue
				}
				g := rootGlobal(st.Addr)
				if g == nil {
					continue
				}
				io := inits[g]
				if io == nil {
					io = &initOf{consts: map[string]bool{}}
					inits[g] = io
				}
				seen := map[ssa.Value]bool{}
				var walk func(v ssa.Value, d int)
				walk = func(v ssa.Value, d int) {
					if v == nil || seen[v] || d > 12 {
						return
					}
					seen[v] = true
					switch x := v.(type) {
					case *ssa.Const:
						if x.Value != nil && x.Value.Kind() == constant.String {
							io.consts[constant.StringVal(x.Value)] = true
						}
						return
					case *ssa.Global:
						if x != g {
							io.vars = append(io.vars, x)
						}
						return
					case *ssa.Function:
						io.funcs = append(io.funcs, x)
						return
					case *ssa.Call:
						if cf := x.Call.StaticCallee(); cf != nil {
							io.funcs = append(io.funcs, cf)
						}
					case *ssa.Alloc, *ssa.MakeMap, *ssa.MakeSlice:
						// a composite built in place: what is stored into it
						var into func(v ssa.Value, d2 int)
						into = func(v ssa.Value, d2 int) {
							if d2 > 4 || v.Referrers() == nil {
								return
							}
							for _, r := range *v.Referrers() {
								switch y := r.(type) {
								case *ssa.MapUpdate:
									walk(y.Key, d+1)
									walk(y.Value, d+1)
								case *ssa.Store:
									walk(y.Val, d+1)
								case *ssa.IndexAddr:
									into(y, d2+1)
								case *ssa.FieldAddr:
									into(y, d2+1)
								case *ssa.Slice:
									into(y, d2+1)
								}
							}
						}
						into(v, 0)
					}
					if ins, ok := v.(ssa.Instruction); ok {
						for _, op := range ins.Operands(nil) {
							if op != nil && *op != nil {
								walk(*op, d+1)
							}
						}
					}
				}
				walk(st.Val, 0)
			}
		}
	}

	byName := map[string]*ssa.Function{}
	for f := range all {
		if f.Pkg != nil && strings.HasSuffix(f.Pkg.Pkg.Path(), "/internal/adapters/httpapi") && f.Parent() == nil && f.Signature.Recv() == nil {
			byName[f.Name()] = f
		}
	}
	out := map[string][]string{}
	for _, r := range roots {
		root := byName[r]
		if root == nil {
			out[r] = []string{"<no such function>"}
			continue
		}
		found := map[string]bool{}
		seenF := map[*ssa.Function]bool{}
		seenG := map[*ssa.Global]bool{}
		queue := []*ssa.Function{root}
		var global func(g *ssa.Global)
		global = func(g *ssa.Global) {
			if seenG[g] {
				return
			}
			seenG[g] = true
			io := inits[g]
			if io == nil {
				return
			}
			match(io.consts, found)
			queue = append(queue, io.funcs...)
			for _, v := range io.vars {
				global(v)
			}
		}
		for len(queue) > 0 {
			f := queue[0]
			queue = queue[1:]
			if f == nil || seenF[f] || !inModule(f) {
				continue
			}
			seenF[f] = true
			match(constsOf(f), found)
			// a static call: its callee; an interface method: every implementation's (CHA, one method each); a
			// function value: VTA's (CHA would take every function of the signature)
			vtaSites := map[ssa.CallInstruction][]*ssa.Function{}
			if n := cg.Nodes[f]; n != nil {
				for _, e := range n.Out {
					vtaSites[e.Site] = append(vtaSites[e.Site], e.Callee.Func)
				}
			}
			for _, b := range f.Blocks {
				for _, ins := range b.Instrs {
					c, ok := ins.(ssa.CallInstruction)
					if !ok {
						continue
					}
					switch {
					case c.Common().StaticCallee() != nil:
						queue = append(queue, c.Common().StaticCallee())
					case c.Common().IsInvoke():
						queue = append(queue, chaSites[c]...)
					default:
						queue = append(queue, vtaSites[c]...)
					}
				}
			}
			queue = append(queue, f.AnonFuncs...)
			for _, b := range f.Blocks {
				for _, ins := range b.Instrs {
					for _, op := range ins.Operands(nil) {
						if op == nil || *op == nil {
							continue
						}
						switch v := (*op).(type) {
						case *ssa.Global:
							global(v)
						case *ssa.Function:
							queue = append(queue, v)
						}
					}
				}
			}
		}
		l := []string{}
		for n := range found {
			l = append(l, n)
		}
		sort.Strings(l)
		out[r] = l
	}
	// $prepared: every given name the API's source states anywhere (any function of the module, any package
	// variable's initialiser), reached from a route or not, by the same matching: the statements it prepares
	prepared := map[string]bool{}
	for f := range all {
		if inModule(f) {
			match(constsOf(f), prepared)
		}
	}
	for _, io := range inits {
		match(io.consts, prepared)
	}
	pl := []string{}
	for n := range prepared {
		pl = append(pl, n)
	}
	sort.Strings(pl)
	out["$prepared"] = pl
	b, _ := json.MarshalIndent(out, "", " ")
	fmt.Println(string(b))
}

func rootGlobal(v ssa.Value) *ssa.Global {
	for i := 0; i < 8; i++ {
		switch x := v.(type) {
		case *ssa.Global:
			return x
		case *ssa.IndexAddr:
			v = x.X
		case *ssa.FieldAddr:
			v = x.X
		case *ssa.UnOp:
			v = x.X
		default:
			return nil
		}
	}
	return nil
}
