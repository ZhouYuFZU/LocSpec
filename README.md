# LocSpec

[**Open the simulator · 打开三维电热仿真工具**](https://zhouyufzu.github.io/LocSpec/)

Explore the three-dimensional temperature field of a battery module under changing load and cooling conditions. Switch between English and Chinese in the header.

- Simulate 1–20 cells with 15–120 states per cell (34 by default). Inspect tab temperatures and internal cross-sections, replay the transient and export CSV results.
- Choose current, heat input and six independent cooling boundaries. Import SOC–temperature resistance and entropy coefficient tables for coupled electrothermal calculations.
- Drag to rotate, right-drag to pan and scroll to zoom. Click a cell for a section view.
- Two precomputed cell designs run directly in WebAssembly. Editing geometry or material properties loads Pyodide 0.27.7, NumPy and SciPy from jsDelivr on demand and computes a new basis in a Web Worker. Allow time for this first download and build. A desktop browser is recommended. Repeated simulations can reuse the basis within the same session.

The default example uses illustrative electrical data. Use measured parameters for quantitative studies. Calculations run on the device. The app does not upload user files or cell parameters. Hosting and dependency requests still use the network.

## 中文使用说明

打开网页即可查看默认十芯模组的仿真结果。点击「电芯设计」切换默认电芯与示例电芯，或修改尺寸、极耳和物性。点击「发热模型」设置容量、内阻及可逆热，或直接导入功率。「六面冷却」支持逐芯逐面设置时变换热系数和介质温度。

两款预设电芯可直接求解。自定义电芯在浏览器后台重新构基，首次需联网加载科学计算库，推荐使用桌面浏览器。求解计时与构基计时分开，均不含初次下载时间。示例电参数仅供演示，改变尺寸后请按实际电芯更新电参数。模型为开环仿真，任意新参数组合的结果需独立验证。

## Run locally

Serve this directory over HTTP with `python -m http.server 8080 --bind 127.0.0.1`, then visit `http://127.0.0.1:8080/`. The Python command is only a static file server. The browser handles model construction and simulation.

- `structured.py` and `build_cell.py` implement the spectral basis construction and operator assembly.
- `browser_basis.js` loads the numerical runtime only when needed.
- `worker.js` and `kernel*.wasm` run the simulation. The precomputed model operators are in `cell*.bin` and `sample*.bin`.

