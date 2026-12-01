window.__ModuleLoader__.load({
	id: "dsh-brain-console",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		let react = require("react");
		let react_jsx_runtime = require("react/jsx-runtime");
		//#region src/api/core.ts
		/** 管理器默认地址；宿主未下发配置时使用。 */
		let apiBase = "http://127.0.0.1:19998";
		/**
		* 覆盖管理器地址（去掉结尾斜杠）。
		* @param url - 完整 http(s) 地址
		*/
		function setApiBase(url) {
			if (url !== "") apiBase = url.replace(/\/+$/, "");
		}
		/**
		* 当前管理器地址（用于提示文案）。
		* @returns 管理器地址
		*/
		const apiBaseUrl = () => apiBase;
		/**
		* 读取宿主配置（同源路由，不走管理器地址）。
		* @returns 宿主生效配置
		*/
		const loadPanelConfig = async () => {
			const response = await fetch("/brain-console/api/config", { cache: "no-store" });
			if (!response.ok) throw new Error(`宿主配置接口不可用（${response.status}）`);
			const data = await response.json();
			if (typeof data.managerUrl !== "string" || typeof data.brainRoot !== "string") throw new Error("宿主为旧版（仅下发 managerUrl）");
			return data;
		};
		/**
		* 保存宿主配置（Brain 根目录 / 管理器地址）。
		* @param patch - 待更新字段；空字符串表示清除并回退环境变量
		* @returns 保存结果与新的生效配置
		*/
		const savePanelConfig = async (patch) => {
			const response = await fetch("/brain-console/api/config", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify(patch)
			});
			try {
				return await response.json();
			} catch {
				return {
					ok: false,
					error: `保存失败（${response.status}）`
				};
			}
		};
		/** 单元动作的中文名。 */
		const ACTION_LABEL = {
			start: "启动",
			stop: "停止",
			restart: "重启"
		};
		/** 从 `<name>:<action>` 里取出正在执行的动作；不属于该单元则为 null。 */
		function busyActionOf(busy, name) {
			if (busy === null) return null;
			const [unit, action] = busy.split(":");
			if (unit !== name) return null;
			return action === "start" || action === "stop" || action === "restart" ? action : null;
		}
		/** GET 并解析 JSON（失败抛 HTTP 状态）。 */
		async function jget(path) {
			const res = await fetch(`${apiBase}${path}`, { cache: "no-store" });
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return await res.json();
		}
		/** POST 并解析 JSON 应答（清理备份要读回删了哪些、释放多少）。 */
		async function postJson(path, body) {
			const res = await fetch(`${apiBase}${path}`, {
				method: "POST",
				headers: body === void 0 ? void 0 : { "Content-Type": "application/json" },
				body: body === void 0 ? void 0 : JSON.stringify(body)
			});
			if (!res.ok) throw new Error(`HTTP ${res.status}`);
			return await res.json();
		}
		/** POST 且不关心响应体（启停/设置类动作）。 */
		async function postManager(path, body) {
			await postJson(path, body);
		}
		/** 诊断包下载地址（zip：状态 + 单元 + 趋势 + 各单元日志尾部）。 */
		const diagnosticsBundleUrl = () => `${apiBase}/diagnostics/bundle`;
		/** 已落盘诊断包的下载地址（自愈记录里点路径即下载）。 */
		const diagnosticsFileUrl = (name) => `${apiBase}/diagnostics/file?name=${encodeURIComponent(name)}`;
		//#endregion
		//#region src/api/backups.ts
		/** 备份对话框的回调做成模块级常量：引用稳定，对话框只在挂载时拉一次列表。 */
		const loadBackups = () => jget("/actions/backups");
		const pruneBackups = (keep) => postJson("/actions/prune-backups", { keep });
		/** 从备份快照恢复（停服 → 安全备份 → 覆盖 → 恢复运行）。 */
		const restoreBackup = (name) => postJson("/actions/restore", { name });
		/** 缓存对话框的回调同样模块级（引用稳定）。 */
		const loadCaches = () => jget("/actions/caches");
		const pruneCaches = (ids) => postJson("/actions/caches/prune", { ids });
		/** 只保留最近若干份自动诊断包。 */
		const pruneAutoRecoverBundles = () => postJson("/auto-recover/prune-bundles", {});
		/** 移除指向已删除诊断包的旧自动恢复事件。 */
		const pruneAutoRecoverEvents = () => postJson("/auto-recover/prune-events", {});
		/** 自愈记录：最近 20 次自动恢复尝试。 */
		const loadAutoRecover = () => jget("/auto-recover");
		/** 指标趋势：一次取满一年，对话框里再按 7/30/90/365 天切窗口。 */
		const loadHistory = () => jget("/status/history?days=365");
		//#endregion
		//#region src/api/health.ts
		/** 系统体检：只读跑 tools/system_checkup.py（约 2 秒）。 */
		const loadSystemCheckup = () => jget("/system/checkup");
		/** 只读查看单张表的列结构与行数（名字经后端 sqlite_master 校验）。 */
		const loadTableInfo = (name) => jget(`/system/table?name=${encodeURIComponent(name)}`);
		/** 只读扫描源码里引用某张表的位置（最多 30 处）。 */
		const loadTableUsage = (name) => jget(`/system/table/usage?name=${encodeURIComponent(name)}`);
		/** 清空体检历史摘要文件（不动当前报告）。 */
		const clearCheckupHistory = () => postJson("/checkup/history/clear", {});
		/** 只读统计 .brain 的目录/数据库占用。 */
		const loadStorageSummary = () => jget("/storage/summary");
		/** 保存磁盘告警阈值（warn_gb / critical_percent）。 */
		const saveStorageThresholds = (warnGb, criticalPercent) => postJson("/storage/thresholds", {
			warn_gb: warnGb,
			critical_percent: criticalPercent
		});
		/** 清理代码里已不存在的僵尸心跳；返回删除的名字列表。 */
		const pruneZombieHeartbeats = () => postJson("/crons/prune-zombies", {});
		/** 趋势告警阈值。 */
		const loadTrendThresholds = () => jget("/trend/thresholds");
		/** 读取定时任务过期阈值。 */
		const loadCronThresholds = () => jget("/cron/thresholds");
		/** 保存定时任务过期阈值。 */
		const saveCronThresholds = (staleHours, staleFactor) => postJson("/cron/thresholds", {
			stale_hours: staleHours,
			stale_factor: staleFactor
		});
		/** 设置/清除某个指标的告警阈值（value 传 null 表示不画线）。 */
		const saveTrendThreshold = (metric, value) => postJson("/trend/thresholds", {
			metric,
			value
		});
		/** 失败边明细：KPI 点开时读一次实时清单。 */
		const loadFailedEdges = () => jget("/quality/failed-edges?limit=80");
		/** 索引与嵌入状态：只读覆盖与新鲜度。 */
		const loadIndexHealth = () => jget("/index/health");
		/** 把一条失败边加入忽略名单（不删边，只从待消解清单隐藏）。 */
		const ignoreFailedEdge = (source, target) => postJson("/quality/failed-edges/ignore", {
			source,
			target
		});
		/** 补嵌/重建任务状态。 */
		const loadEmbedStatus = () => jget("/embed/status");
		/** 启动补嵌/重建任务（vec:fill / vec:rebuild / chunk:fill / chunk:rebuild）。 */
		const startEmbed = (mode) => postJson("/embed/start", { mode });
		/** 请求取消当前任务（当前笔记处理完即停）。 */
		const cancelEmbed = () => postJson("/embed/cancel", {});
		//#endregion
		//#region src/icon.tsx
		function BrainConsoleIcon({ size = 16, title = "TiSenT Brain" }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				role: "img",
				"aria-label": title,
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.6,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: "12",
						cy: "4.5",
						r: "2.5"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m10.2 6.3-3.9 3.9" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: "4.5",
						cy: "12",
						r: "2.5"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M7 12h10" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: "19.5",
						cy: "12",
						r: "2.5"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m13.8 17.7 3.9-3.9" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: "12",
						cy: "19.5",
						r: "2.5"
					})
				]
			});
		}
		//#endregion
		//#region src/hooks/actions/useActionBusy.ts
		/** 面板动作的共享 busy/error 状态。 */
		/**
		* 创建动作共享状态。
		* @returns busy/error 与 setter
		*/
		function useActionBusy() {
			const [busy, setBusy] = (0, react.useState)(null);
			const [actionError, setActionError] = (0, react.useState)(null);
			return {
				busy,
				actionError,
				setBusy,
				setActionError
			};
		}
		//#endregion
		//#region src/ui/errors.ts
		/**
		* 把未知异常收敛成一句话。
		*
		* 浏览器 fetch 的网络失败只有 TypeError（连接被拒绝/超时），换成中文便于阅读；
		* 其余异常直接用 message。
		*/
		function reasonOf(error) {
			if (error instanceof TypeError) return "连接被拒绝或超时";
			return error instanceof Error ? error.message : String(error);
		}
		//#endregion
		//#region src/hooks/actions/useMaintenanceActions.ts
		/** 维护动作：立即备份一次。 */
		/**
		* 组装维护动作。
		* @param params - 刷新入口与共享 busy 状态
		* @returns 维护动作
		*/
		function useMaintenanceActions({ load, setBusy, setActionError }) {
			return { backup: (0, react.useCallback)(async () => {
				setBusy("backup");
				setActionError(null);
				try {
					await postManager("/actions/backup");
					await load();
				} catch (error) {
					setActionError(`备份失败：${reasonOf(error)}`);
				} finally {
					setBusy(null);
				}
			}, [
				load,
				setBusy,
				setActionError
			]) };
		}
		//#endregion
		//#region src/hooks/actions/useUnitActions.ts
		/** 单元启停、分组批量、随管理器启动与接管。 */
		/**
		* 组装单元级动作。
		* @param params - 单元列表、刷新入口、日志与共享 busy 状态
		* @returns 单元动作
		*/
		function useUnitActions({ units, load, log, readLog, setBusy, setActionError }) {
			return {
				act: (0, react.useCallback)(async (name, action) => {
					setBusy(`${name}:${action}`);
					setActionError(null);
					try {
						await postManager(`/units/${name}/${action}`);
						await load();
						if (log?.name === name) await readLog(name);
					} catch (error) {
						setActionError(`${name} ${ACTION_LABEL[action]}失败：${reasonOf(error)}`);
					} finally {
						setBusy(null);
					}
				}, [
					load,
					log,
					readLog,
					setBusy,
					setActionError
				]),
				startGroup: (0, react.useCallback)(async (group) => {
					const targets = units.filter((unit) => unit.group === group && !unit.running);
					if (targets.length === 0) return;
					setBusy(`group:${group}`);
					setActionError(null);
					const failures = [];
					try {
						const batch = await postJson("/units/start-batch", { group }).catch((error) => {
							if (error instanceof Error && error.message === "HTTP 404") return null;
							throw error;
						});
						if (batch === null) for (const unit of targets) try {
							await postManager(`/units/${unit.name}/start`);
						} catch (error) {
							failures.push(`${unit.name}：${reasonOf(error)}`);
						}
						else for (const item of batch.failed) failures.push(`${item.name}：${item.error}`);
						await load();
					} catch (error) {
						setActionError(`${group}批量启动失败：${reasonOf(error)}`);
						return;
					} finally {
						setBusy(null);
					}
					if (failures.length > 0) setActionError(`${group}有 ${failures.length} 个没启动：${failures.join("；")}`);
				}, [
					load,
					units,
					setBusy,
					setActionError
				]),
				stopGroupNow: (0, react.useCallback)(async (group, names) => {
					setBusy(`stop-group:${group}`);
					setActionError(null);
					const failures = [];
					try {
						const batch = await postJson("/units/stop-batch", { group }).catch((error) => {
							if (error instanceof Error && error.message === "HTTP 404") return null;
							throw error;
						});
						if (batch === null) for (const name of names) try {
							await postManager(`/units/${name}/stop`);
						} catch (error) {
							failures.push(`${name}：${reasonOf(error)}`);
						}
						else for (const item of batch.failed) failures.push(`${item.name}：${item.error}`);
						await load();
					} catch (error) {
						setActionError(`${group}批量停止失败：${reasonOf(error)}`);
						return;
					} finally {
						setBusy(null);
					}
					if (failures.length > 0) setActionError(`${group}有 ${failures.length} 个没停下来：${failures.join("；")}`);
				}, [
					load,
					setBusy,
					setActionError
				]),
				restartGroupNow: (0, react.useCallback)(async (group, names) => {
					setBusy(`restart-group:${group}`);
					setActionError(null);
					const failures = [];
					try {
						const batch = await postJson("/units/restart-batch", { group }).catch((error) => {
							if (error instanceof Error && error.message === "HTTP 404") return null;
							throw error;
						});
						if (batch === null) for (const name of names) try {
							await postManager(`/units/${name}/restart`);
						} catch (error) {
							failures.push(`${name}：${reasonOf(error)}`);
						}
						else for (const item of batch.failed) failures.push(`${item.name}：${item.error}`);
						await load();
						if (log !== null && names.includes(log.name)) await readLog(log.name, true);
					} catch (error) {
						setActionError(`${group}批量重启失败：${reasonOf(error)}`);
						return;
					} finally {
						setBusy(null);
					}
					if (failures.length > 0) setActionError(`${group}有 ${failures.length} 个没重启：${failures.join("；")}`);
				}, [
					load,
					log,
					readLog,
					setBusy,
					setActionError
				]),
				setUnitEnabled: (0, react.useCallback)(async (name, enabled) => {
					setBusy(`${name}:enabled`);
					setActionError(null);
					try {
						await postManager(`/units/${name}/enabled`, { enabled });
						await load();
					} catch (error) {
						setActionError(`${name} 设置失败：${reasonOf(error)}`);
					} finally {
						setBusy(null);
					}
				}, [
					load,
					setBusy,
					setActionError
				]),
				adoptUnit: (0, react.useCallback)(async (name) => {
					setBusy(`${name}:adopt`);
					setActionError(null);
					try {
						await postManager(`/units/${name}/adopt`);
						await load();
					} catch (error) {
						setActionError(`${name} 接管失败：${reasonOf(error)}`);
					} finally {
						setBusy(null);
					}
				}, [
					load,
					setBusy,
					setActionError
				])
			};
		}
		//#endregion
		//#region src/hooks/useConsoleActions.ts
		/**
		* 面板的写操作：单元启停、分组批量、随管理器启动、接管、备份。
		*
		* 所有动作都走同一套节奏：置 busy → 请求管理器 → 重新拉 /units（以管理器为准）
		* → 清 busy。失败收敛成一行提示放在 actionError 里。
		*
		* 「停止有在跑依赖者的单元先确认」是页面层的交互决策，不放在这里：
		* 这里只负责真正下发。
		*/
		/**
		* 组装面板写操作。
		* @param params - 单元列表、刷新入口与日志读取
		* @returns busy/error 状态与各动作
		*/
		function useConsoleActions({ units, load, log, readLog }) {
			const state = useActionBusy();
			const unit = useUnitActions({
				units,
				load,
				log,
				readLog,
				setBusy: state.setBusy,
				setActionError: state.setActionError
			});
			const maintenance = useMaintenanceActions({
				load,
				setBusy: state.setBusy,
				setActionError: state.setActionError
			});
			return {
				busy: state.busy,
				actionError: state.actionError,
				setActionError: state.setActionError,
				...unit,
				...maintenance
			};
		}
		//#endregion
		//#region src/prefs.ts
		/** 可选的刷新间隔（秒）。 */
		const REFRESH_OPTIONS = [
			5,
			10,
			30,
			60
		];
		/** 可选的日志行数。 */
		const LOG_LINE_OPTIONS = [
			120,
			300,
			1e3
		];
		/** 日志级别过滤选项。 */
		const LOG_LEVELS = [
			["all", "全部"],
			["warn", "警告"],
			["error", "错误"]
		];
		/** 默认偏好。 */
		const DEFAULT_PREFS = {
			refreshSeconds: 5,
			logLines: 120,
			logLevel: "all",
			groupOrder: [],
			collapsedGroups: [],
			lastLogUnit: "",
			logDockOpen: false
		};
		const STORAGE_KEY$1 = "brain.console.prefs.v1";
		const listeners = /* @__PURE__ */ new Set();
		const isStringArray = (value) => Array.isArray(value) && value.every((item) => typeof item === "string");
		/**
		* 读取偏好；损坏或非法值回退默认值。
		* @returns 当前偏好
		*/
		function loadPrefs() {
			try {
				const raw = window.localStorage.getItem(STORAGE_KEY$1);
				if (raw !== null) {
					const parsed = JSON.parse(raw);
					const prefs = { ...DEFAULT_PREFS };
					const seconds = parsed.refreshSeconds;
					if (typeof seconds === "number" && REFRESH_OPTIONS.includes(seconds)) prefs.refreshSeconds = seconds;
					const lines = parsed.logLines;
					if (typeof lines === "number" && LOG_LINE_OPTIONS.includes(lines)) prefs.logLines = lines;
					const level = parsed.logLevel;
					if (level === "all" || level === "warn" || level === "error") prefs.logLevel = level;
					if (isStringArray(parsed.groupOrder)) prefs.groupOrder = parsed.groupOrder;
					if (isStringArray(parsed.collapsedGroups)) prefs.collapsedGroups = parsed.collapsedGroups;
					if (typeof parsed.lastLogUnit === "string") prefs.lastLogUnit = parsed.lastLogUnit;
					if (typeof parsed.logDockOpen === "boolean") prefs.logDockOpen = parsed.logDockOpen;
					return prefs;
				}
			} catch {}
			return { ...DEFAULT_PREFS };
		}
		/**
		* 合并并保存偏好，随后通知订阅者。
		* @param patch - 要更新的字段
		* @returns 保存后的完整偏好
		*/
		function savePrefs(patch) {
			const next = {
				...loadPrefs(),
				...patch
			};
			try {
				window.localStorage.setItem(STORAGE_KEY$1, JSON.stringify(next));
			} catch {}
			for (const listener of listeners) listener(next);
			return next;
		}
		/**
		* 订阅偏好变化。
		* @param listener - 收到新偏好时调用
		* @returns 取消订阅
		*/
		function subscribePrefs(listener) {
			listeners.add(listener);
			return () => {
				listeners.delete(listener);
			};
		}
		//#endregion
		//#region src/ui/format.ts
		/**
		* 展示层格式化：计数、容量的千分位与单位、时刻、相对时间、运行时长。
		*
		* 这里只做格式化，不参与状态判断 —— 单元是否运行一律以 `/units` 的 `state` 为准。
		*/
		/**
		* 千分位计数。
		* @param value - 计数；null 表示管理器没给值
		* @returns 形如 `54,081`；null 返回破折号
		*/
		function formatCount(value) {
			return value === null ? "—" : value.toLocaleString("zh-CN");
		}
		/**
		* 容量：不足 1 MB 用 KB，不足 1024 MB 用 MB，否则换成 GB 并保留一位小数。
		* @param value - 兆字节数；null 表示未知
		* @returns 形如 `512 KB` / `605 MB` / `1.4 GB`；null 返回破折号
		*/
		function formatMegabytes(value) {
			if (value === null) return "—";
			if (value < 1) return `${Math.round(value * 1024)} KB`;
			if (value < 1024) return `${Math.round(value)} MB`;
			return `${(value / 1024).toFixed(1)} GB`;
		}
		/**
		* 解析管理器给的本地时间文本（无时区后缀），按浏览器本地时区理解。
		* @param text - 形如 `2026-11-07 17:00:30`
		* @returns Date；缺失或不可解析返回 null
		*/
		function parseLocalTime(text) {
			if (text === null) return null;
			const parsed = new Date(text.replace(" ", "T"));
			return Number.isNaN(parsed.getTime()) ? null : parsed;
		}
		/**
		* 相对时间：刚刚 / N 分钟前 / N 小时前 / N 天前。
		* @param text - 管理器给的本地时间文本
		* @param now - 当前毫秒时间戳
		* @returns 相对描述；缺失或不可解析返回破折号
		*/
		function formatRelative(text, now) {
			const at = parseLocalTime(text);
			if (at === null) return "—";
			const seconds = Math.max(0, Math.round((now - at.getTime()) / 1e3));
			if (seconds < 60) return "刚刚";
			const minutes = Math.round(seconds / 60);
			if (minutes < 60) return `${minutes} 分钟前`;
			const hours = Math.round(minutes / 60);
			if (hours < 24) return `${hours} 小时前`;
			return `${Math.round(hours / 24)} 天前`;
		}
		/**
		* 运行时长，用于运行中单元的元信息行。
		* @param startedAt - 启动时间文本；未运行为 null
		* @param now - 当前毫秒时间戳
		* @returns 形如 `2 小时 31 分`；缺失或不可解析返回 null
		*/
		function formatUptime(startedAt, now) {
			const at = parseLocalTime(startedAt);
			if (at === null) return null;
			const minutes = Math.floor((now - at.getTime()) / 6e4);
			if (minutes < 1) return "不到 1 分钟";
			if (minutes < 60) return `${minutes} 分钟`;
			const hours = Math.floor(minutes / 60);
			const rest = minutes % 60;
			if (hours < 24) return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分`;
			return `${Math.floor(hours / 24)} 天 ${hours % 24} 小时`;
		}
		/**
		* 短时刻：省略年份，用于指标卡副标题这类窄位置。
		* @param text - 形如 `2026-11-07 17:01`
		* @returns 形如 `11-07 17:01`；缺失或不可解析返回破折号
		*/
		function formatShortMoment(text) {
			if (text === null) return "—";
			const match = /^\d{4}-(\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(text);
			return match === null ? text : `${match[1]} ${match[2]}`;
		}
		/**
		* 24 小时制时钟文本。
		* @param now - 当前毫秒时间戳
		* @returns 形如 `19:32:05`
		*/
		function formatClock(now) {
			const date = new Date(now);
			const pad = (value) => String(value).padStart(2, "0");
			return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
		}
		//#endregion
		//#region src/hooks/useConsoleFeed.ts
		/**
		* 面板数据源：轮询管理器（单元列表 / 概览 / 开机启动状态）。
		*
		* 默认 5 秒一次（设置页可改 5/10/30/60 秒）；手动刷新时额外触发一次外部回调（趋势历史也顺手刷新）。
		* 连接失败只记录错误、保留上一份数据，避免面板闪成空白。
		*/
		/**
		* 轮询管理器状态。
		* @param onManualRefresh - 手动刷新时的额外回调（例如刷新趋势历史）
		* @returns 单元列表、概览与刷新入口
		*/
		function useConsoleFeed(onManualRefresh) {
			const [units, setUnits] = (0, react.useState)([]);
			const [overview, setOverview] = (0, react.useState)(null);
			const [autostart, setAutostart] = (0, react.useState)(null);
			const [loaded, setLoaded] = (0, react.useState)(false);
			const [refreshing, setRefreshing] = (0, react.useState)(false);
			const [connectionError, setConnectionError] = (0, react.useState)(null);
			const [updatedAt, setUpdatedAt] = (0, react.useState)(null);
			const [refreshSeconds, setRefreshSeconds] = (0, react.useState)(() => loadPrefs().refreshSeconds);
			const manualRefresh = (0, react.useRef)(onManualRefresh);
			manualRefresh.current = onManualRefresh;
			const load = (0, react.useCallback)(async (manual = false) => {
				if (manual) setRefreshing(true);
				try {
					const [unitsAnswer, status, boot] = await Promise.all([
						jget("/units"),
						jget("/status"),
						jget("/autostart").catch(() => null)
					]);
					setUnits(unitsAnswer.units);
					setOverview(status);
					setAutostart(boot);
					setConnectionError(null);
					setUpdatedAt(formatClock(Date.now()));
					if (manual) manualRefresh.current?.();
				} catch (error) {
					setConnectionError(reasonOf(error));
				} finally {
					setLoaded(true);
					if (manual) setRefreshing(false);
				}
			}, []);
			(0, react.useEffect)(() => subscribePrefs((next) => setRefreshSeconds(next.refreshSeconds)), []);
			(0, react.useEffect)(() => {
				load();
			}, [load]);
			(0, react.useEffect)(() => {
				const timer = setInterval(() => void load(), refreshSeconds * 1e3);
				return () => clearInterval(timer);
			}, [load, refreshSeconds]);
			return {
				units,
				overview,
				autostart,
				loaded,
				refreshing,
				connectionError,
				updatedAt,
				load
			};
		}
		//#endregion
		//#region src/hooks/useCronAlerts.ts
		/** 定时任务健康度：顶部只显示过期/失效计数。 */
		/**
		* 读取 cron 告警计数；管理器不可达时保留上一次读数。
		* @param updatedAt - 面板刷新时间戳，用作重试触发
		* @returns 计数或 null（尚未取到）
		*/
		function useCronAlerts(updatedAt) {
			const [alerts, setAlerts] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				(async () => {
					try {
						const health = await loadIndexHealth();
						setAlerts({
							stale: health.stale_crons?.length ?? 0,
							zombies: health.zombie_crons?.length ?? 0
						});
					} catch {}
				})();
			}, [updatedAt]);
			return alerts;
		}
		//#endregion
		//#region src/hooks/useHistory.ts
		/**
		* 趋势历史：一次取满一年，对话框里再按 7/30/90/365 天切窗口。
		*
		* 采样一天四次（6 小时一行），不需要跟着 5 秒轮询走；挂载时和手动刷新时各拉一次。
		*/
		/**
		* 指标历史数据源。
		* @returns 历史序列与刷新入口
		*/
		function useHistory() {
			const [history, setHistory] = (0, react.useState)(null);
			return {
				history,
				refreshHistory: (0, react.useCallback)(async () => {
					try {
						setHistory(await loadHistory());
					} catch {}
				}, [])
			};
		}
		//#endregion
		//#region src/hooks/useLogDock.ts
		/**
		* 日志控制台状态：打开/关闭、4 秒静默刷新、暂停、行数切换、清空。
		*
		* 刷新只更新「还开着的那个单元」——轮询回来时面板可能已经关了或换了单元。
		*/
		/** 日志面板打开时的静默刷新间隔（毫秒）。 */
		const LOG_POLL_MS = 4e3;
		/**
		* 日志控制台状态机。
		* @returns 当前日志、刷新/暂停/行数/清空入口
		*/
		function useLogDock() {
			const [log, setLog] = (0, react.useState)(null);
			const [lines, setLines] = (0, react.useState)(() => loadPrefs().logLines);
			const [paused, setPaused] = (0, react.useState)(false);
			const [clearing, setClearing] = (0, react.useState)(false);
			const readLog = (0, react.useCallback)(async (name, silent = false, readLines = lines) => {
				if (!silent) setLog((previous) => previous?.name === name ? {
					...previous,
					loading: true
				} : {
					name,
					text: "",
					at: "",
					loading: true
				});
				try {
					const answer = await jget(`/units/${name}/log?lines=${readLines}`);
					setLog((previous) => previous !== null && previous.name === name ? {
						name,
						text: answer.log || "（暂无日志）",
						at: formatClock(Date.now()),
						loading: false
					} : previous);
				} catch (error) {
					if (silent) return;
					setLog((previous) => previous !== null && previous.name === name ? {
						name,
						text: `读取失败：${reasonOf(error)}`,
						at: formatClock(Date.now()),
						loading: false
					} : previous);
				}
			}, [lines]);
			const logName = log?.name ?? null;
			(0, react.useEffect)(() => {
				if (logName === null || paused) return;
				const timer = setInterval(() => {
					readLog(logName, true);
				}, LOG_POLL_MS);
				return () => clearInterval(timer);
			}, [
				logName,
				paused,
				readLog
			]);
			const toggleLog = (0, react.useCallback)((name) => {
				if (log !== null && log.name === name) {
					setLog(null);
					savePrefs({ logDockOpen: false });
					return;
				}
				setPaused(false);
				savePrefs({
					lastLogUnit: name,
					logDockOpen: true
				});
				readLog(name);
			}, [log, readLog]);
			(0, react.useEffect)(() => subscribePrefs((prefs) => setLines(prefs.logLines)), []);
			const cycleLines = () => {
				const next = LOG_LINE_OPTIONS[(LOG_LINE_OPTIONS.indexOf(lines) + 1) % LOG_LINE_OPTIONS.length] ?? LOG_LINE_OPTIONS[0];
				savePrefs({ logLines: next });
				setLines(next);
				if (log !== null) readLog(log.name, true, next);
			};
			const closeLog = () => {
				setLog(null);
				savePrefs({ logDockOpen: false });
			};
			return {
				log,
				logName,
				lines,
				paused,
				clearing,
				readLog,
				toggleLog,
				cycleLines,
				setPaused,
				closeLog,
				clearLogNow: (0, react.useCallback)(async () => {
					if (log === null) return;
					setClearing(true);
					try {
						await postManager(`/units/${log.name}/truncate-log`);
						await readLog(log.name, true);
					} finally {
						setClearing(false);
					}
				}, [log, readLog])
			};
		}
		//#endregion
		//#region src/hooks/useDiskAlert.ts
		/** 磁盘告警读数：随面板刷新拉取存储概览，并允许设置页回传新阈值。 */
		/**
		* 拉取磁盘读数与告警阈值。
		* @param updatedAt - 面板数据刷新时间；变化时重新拉取
		* @returns 磁盘状态与阈值 setter
		*/
		function useDiskAlert(updatedAt) {
			const [diskFree, setDiskFree] = (0, react.useState)(null);
			const [diskTotal, setDiskTotal] = (0, react.useState)(null);
			const [diskThresholds, setDiskThresholds] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				(async () => {
					try {
						const summary = await loadStorageSummary();
						setDiskFree(summary.disk?.free_bytes ?? null);
						setDiskTotal(summary.disk?.total_bytes ?? null);
						setDiskThresholds(summary.thresholds ?? null);
					} catch {}
				})();
			}, [updatedAt]);
			return {
				diskFree,
				diskTotal,
				diskThresholds,
				diskPercent: diskFree !== null && diskTotal !== null && diskTotal > 0 ? diskFree / diskTotal * 100 : null,
				setDiskThresholds
			};
		}
		//#endregion
		//#region src/hooks/useConsoleShortcuts.ts
		/** 面板快捷键：r 刷新、/ 聚焦日志过滤、Esc 收起日志（有对话框时交给对话框）。 */
		/**
		* 注册面板快捷键。
		* @param options - 刷新与收起日志回调
		*/
		function useConsoleShortcuts({ refresh, closeLog }) {
			(0, react.useEffect)(() => {
				const onKeyDown = (event) => {
					const target = event.target instanceof HTMLElement ? event.target : null;
					const typing = target !== null && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
					if (event.key === "Escape") {
						if (document.querySelector("[role=\"dialog\"]") !== null) return;
						closeLog();
						return;
					}
					if (typing || event.ctrlKey || event.metaKey || event.altKey) return;
					if (event.key === "r") {
						event.preventDefault();
						refresh();
					}
					if (event.key === "/") {
						event.preventDefault();
						document.querySelector(".bc-dock-filter")?.focus();
					}
				};
				window.addEventListener("keydown", onKeyDown);
				return () => window.removeEventListener("keydown", onKeyDown);
			}, [refresh, closeLog]);
		}
		//#endregion
		//#region src/hooks/useManagerControls.ts
		/** 管理器控制：开机启动、由宿主拉起、关闭启动器。 */
		/**
		* 管理宿主侧管理器动作。
		* @param params - 自动启动状态、刷新与错误写入
		* @returns 忙碌标记与动作
		*/
		function useManagerControls({ autostart, reload, setActionError }) {
			const [workingBusy, setWorkingBusy] = (0, react.useState)(null);
			const toggleAutostart = async () => {
				if (autostart === null || !autostart.supported) return;
				setWorkingBusy("autostart");
				setActionError(null);
				try {
					await postManager("/autostart", { enabled: !autostart.enabled });
					await reload();
				} catch (error) {
					setActionError(`开机启动设置失败：${reasonOf(error)}`);
				} finally {
					setWorkingBusy(null);
				}
			};
			const startManager = async () => {
				setWorkingBusy("manager");
				try {
					const res = await fetch("/brain-console/api/manager/start", { method: "POST" });
					if (!res.ok) throw new Error(`HTTP ${res.status}`);
					await reload();
				} finally {
					setWorkingBusy(null);
				}
			};
			const shutdownManager = async () => {
				setWorkingBusy("manager-stop");
				try {
					await postManager("/manager/stop");
				} catch (error) {
					setActionError(`关闭启动器失败：${reasonOf(error)}`);
				} finally {
					setWorkingBusy(null);
				}
			};
			return {
				workingBusy,
				toggleAutostart,
				startManager,
				shutdownManager
			};
		}
		//#endregion
		//#region src/hooks/usePanelDialogState.ts
		/** 面板弹窗状态：只负责开关与关闭分发，不含业务数据。 */
		/**
		* 管理面板弹窗开关。
		* @returns 开关状态与操作
		*/
		function usePanelDialogState() {
			const [backupOpen, setBackupOpen] = (0, react.useState)(false);
			const [cacheOpen, setCacheOpen] = (0, react.useState)(false);
			const [failedOpen, setFailedOpen] = (0, react.useState)(false);
			const [indexOpen, setIndexOpen] = (0, react.useState)(false);
			const [autoRecoverOpen, setAutoRecoverOpen] = (0, react.useState)(false);
			const [checkupOpen, setCheckupOpen] = (0, react.useState)(false);
			const [storageOpen, setStorageOpen] = (0, react.useState)(false);
			const [dependencyOpen, setDependencyOpen] = (0, react.useState)(false);
			const [clearLogOpen, setClearLogOpen] = (0, react.useState)(false);
			const [shutdownOpen, setShutdownOpen] = (0, react.useState)(false);
			const [trend, setTrend] = (0, react.useState)(null);
			const [detailName, setDetailName] = (0, react.useState)(null);
			const [stopGroup, setStopGroup] = (0, react.useState)(null);
			const [restartGroup, setRestartGroup] = (0, react.useState)(null);
			const [stopUnit, setStopUnit] = (0, react.useState)(null);
			const open = {
				backup: backupOpen,
				cache: cacheOpen,
				failed: failedOpen,
				index: indexOpen,
				autoRecover: autoRecoverOpen,
				checkup: checkupOpen,
				storage: storageOpen,
				dependency: dependencyOpen,
				clearLog: clearLogOpen,
				shutdown: shutdownOpen
			};
			const closeDialog = (key) => {
				switch (key) {
					case "backup":
						setBackupOpen(false);
						break;
					case "cache":
						setCacheOpen(false);
						break;
					case "failed":
						setFailedOpen(false);
						break;
					case "index":
						setIndexOpen(false);
						break;
					case "autoRecover":
						setAutoRecoverOpen(false);
						break;
					case "checkup":
						setCheckupOpen(false);
						break;
					case "storage":
						setStorageOpen(false);
						break;
					case "dependency":
						setDependencyOpen(false);
						break;
					case "clearLog":
						setClearLogOpen(false);
						break;
					case "shutdown":
						setShutdownOpen(false);
						break;
				}
			};
			return {
				open,
				trend,
				detailName,
				stopGroup,
				restartGroup,
				stopUnit,
				setTrend,
				setDetailName,
				setStopGroup,
				setRestartGroup,
				setStopUnit,
				openBackup: () => setBackupOpen(true),
				openCache: () => setCacheOpen(true),
				openFailed: () => setFailedOpen(true),
				openIndex: () => setIndexOpen(true),
				openAutoRecover: () => setAutoRecoverOpen(true),
				openCheckup: () => setCheckupOpen(true),
				openStorage: () => setStorageOpen(true),
				openDependency: () => setDependencyOpen(true),
				openClearLog: () => setClearLogOpen(true),
				openShutdown: () => setShutdownOpen(true),
				closeDialog,
				showFailed: () => {
					setTrend(null);
					setFailedOpen(true);
				}
			};
		}
		/** 单元详情弹窗的目标单元。 */
		function findDetailUnit(units, detailName) {
			return detailName === null ? void 0 : units.find((unit) => unit.name === detailName);
		}
		//#endregion
		//#region src/hooks/usePanelPrefs.ts
		/** 面板本地偏好：订阅 prefs 变更，并提供分组折叠切换。 */
		/**
		* 管理面板本地偏好。
		* @returns 当前偏好与折叠切换
		*/
		function usePanelPrefs() {
			const [prefs, setPrefs] = (0, react.useState)(() => loadPrefs());
			(0, react.useEffect)(() => subscribePrefs(setPrefs), []);
			const toggleGroupCollapsed = (group) => {
				savePrefs({ collapsedGroups: prefs.collapsedGroups.includes(group) ? prefs.collapsedGroups.filter((name) => name !== group) : [...prefs.collapsedGroups, group] });
			};
			return {
				prefs,
				toggleGroupCollapsed
			};
		}
		//#endregion
		//#region src/hooks/unitGroups.ts
		/**
		* 从单元列表派生分组视图数据。
		* @param units - 受管单元
		* @param prefs - 面板偏好（分组顺序）
		* @returns 分组派生值
		*/
		function deriveUnitGroups(units, prefs) {
			const running = units.filter((unit) => unit.running).length;
			const abnormalCount = units.filter((unit) => unit.state !== "运行中" && unit.state !== "已停止").length;
			const rawGroups = Array.from(new Set(units.map((unit) => unit.group)));
			const groups = [...prefs.groupOrder.filter((name) => rawGroups.includes(name)), ...rawGroups.filter((name) => !prefs.groupOrder.includes(name))];
			const dependentsByUnit = {};
			for (const unit of units) for (const dependency of unit.depends ?? []) dependentsByUnit[dependency] = [...dependentsByUnit[dependency] ?? [], unit.name];
			return {
				running,
				abnormalCount,
				groups,
				dependentsByUnit
			};
		}
		//#endregion
		//#region src/hooks/useUnitGroups.ts
		/**
		* 从单元列表派生分组视图数据。
		* @param units - 受管单元
		* @param prefs - 面板偏好（分组顺序与折叠）
		* @param toggleGroupCollapsed - 折叠切换
		* @returns 分组派生值
		*/
		function useUnitGroups(units, prefs, toggleGroupCollapsed) {
			return {
				...deriveUnitGroups(units, prefs),
				toggleGroupCollapsed
			};
		}
		//#endregion
		//#region src/ui/primitives.ts
		const primitives = require("@deepseek-ai/dsh-client-ui-primitives");
		/** 宿主的按钮原子。 */
		const Button = primitives.Button;
		/** 宿主的锚定菜单：分组线、勾选态、键盘走位与关闭都由它负责。 */
		const Menu = primitives.Menu;
		/** 宿主的模态框原子：遮罩、Esc、焦点归还都由它负责。 */
		const Modal = primitives.Modal;
		/** 宿主的状态灯原子。 */
		const StateDot = primitives.StateDot;
		/** 宿主的悬停提示。 */
		const Tooltip = primitives.Tooltip;
		/** 列表图标：查看日志。 */
		const IconList = primitives.IconFlatListOutlineRegular;
		/** 刷新图标：刷新状态、重启单元。 */
		const IconRefresh = primitives.IconRefreshOutlineRegular;
		/** 方块图标：停止单元。 */
		const IconStop = primitives.IconStopFillRegular;
		/** 三角图标：启动单元。 */
		const IconPlay = primitives.IconPlayOutlineRegular;
		/** 下箭头图标：收起面板。 */
		const IconChevronDown = primitives.IconChevronDownOutlineRegular;
		/** 省略号图标：收纳更多操作的菜单入口。 */
		const IconEllipsis = primitives.IconEllipsisOutlineRegular;
		/** 盾牌图标：受保护、不可清理。 */
		const IconShield = primitives.IconShieldOutlineRegular;
		/** 复制图标：复制当前看得到的日志。 */
		const IconCopy = primitives.IconCopyOutlineRegular;
		/** 对勾图标：复制成功的瞬时反馈。 */
		const IconCheck = primitives.IconCheckOutlineRegular;
		/** 暂停图标：日志面板停止自动刷新。 */
		const IconPause = primitives.IconPauseOutlineRegular;
		/** 垃圾桶图标：清空日志。 */
		const IconTrash = primitives.IconTrashOutlineRegular;
		//#endregion
		//#region src/ui/settings/SettingsSection.tsx
		/**
		* 设置页的一个分组容器：标题 + 说明 + 内容；可选折叠并记住状态。
		*/
		const STORAGE_KEY = "brain.settings.collapsed.v1";
		/** 读取折叠状态表（标题 → 是否折叠）。 */
		function readStored() {
			try {
				const raw = window.localStorage.getItem(STORAGE_KEY);
				const parsed = raw === null ? null : JSON.parse(raw);
				return typeof parsed === "object" && parsed !== null ? parsed : {};
			} catch {
				return {};
			}
		}
		/** 写入折叠状态。 */
		function writeStored(value) {
			try {
				window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
			} catch {}
		}
		/**
		* 渲染设置分组。
		* @param props - 标题、说明、内容与折叠配置
		* @returns 分组元素
		*/
		function SettingsSection({ title, description, children, collapsible = false, defaultCollapsed = false }) {
			const [collapsed, setCollapsed] = (0, react.useState)(() => {
				if (!collapsible) return false;
				return readStored()[title] ?? defaultCollapsed;
			});
			const toggle = () => {
				const next = !collapsed;
				setCollapsed(next);
				writeStored({
					...readStored(),
					[title]: next
				});
			};
			const body = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [description !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: description }), children] });
			if (!collapsible) return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "bc-settings-group",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: title }), body]
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "bc-settings-group",
				"data-collapsible": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					className: "bc-settings-collapse",
					"aria-expanded": !collapsed,
					onClick: toggle,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "bc-settings-caret",
						"data-collapsed": collapsed || void 0,
						children: "▾"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: title })]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-settings-body",
					hidden: collapsed,
					children: body
				})]
			});
		}
		//#endregion
		//#region src/ui/settings/PathSettings.tsx
		/**
		* 路径设置：Brain 根目录与管理器地址，保存到宿主配置文件；
		* launcher / 脚本 / 日志等路径由根目录自动派生，这里只读展示。
		*/
		/**
		* 渲染路径设置分组。
		* @param props - 提示回调
		* @returns 分组元素
		*/
		function PathSettings({ onNotice, onError }) {
			const [config, setConfig] = (0, react.useState)(null);
			const [configError, setConfigError] = (0, react.useState)(null);
			const [brainRoot, setBrainRoot] = (0, react.useState)("");
			const [managerUrl, setManagerUrl] = (0, react.useState)("");
			const [saving, setSaving] = (0, react.useState)(false);
			(0, react.useEffect)(() => {
				(async () => {
					try {
						const answer = await loadPanelConfig();
						setConfig(answer);
						setBrainRoot(answer.brainRoot);
						setManagerUrl(answer.managerUrl);
					} catch (e) {
						setConfigError(reasonOf(e));
					}
				})();
			}, []);
			const save = async () => {
				setSaving(true);
				try {
					const result = await savePanelConfig({
						brainRoot: brainRoot.trim(),
						managerUrl: managerUrl.trim()
					});
					if (!result.ok || result.config === void 0) {
						onError?.(result.error ?? "路径配置保存失败");
						return;
					}
					setConfig(result.config);
					setBrainRoot(result.config.brainRoot);
					setManagerUrl(result.config.managerUrl);
					setApiBase(result.config.managerUrl);
					onNotice?.("路径配置已保存：管理器地址即时生效，Brain 路径在下次启动管理器时生效");
				} catch (e) {
					onError?.(reasonOf(e));
				} finally {
					setSaving(false);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SettingsSection, {
				title: "路径",
				description: "Brain 根目录与管理器地址。其余路径（launcher / 脚本 / 日志）由根目录自动派生，不用逐个填。",
				collapsible: true,
				defaultCollapsed: true,
				children: [
					configError !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-index-note",
						children: [
							"宿主路径配置暂不可用（",
							configError,
							"）。重启 DSH Web 后这里可编辑。"
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-settings-row",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: "bc-settings-wide",
								children: ["Brain 根目录", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "bc-settings-input-wide",
									value: brainRoot,
									disabled: config === null || saving,
									placeholder: "留空则用 BRAIN_ROOT 环境变量",
									onChange: (event) => setBrainRoot(event.target.value),
									"aria-label": "Brain 根目录"
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: "bc-settings-wide",
								children: ["管理器地址", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "bc-settings-input-wide",
									value: managerUrl,
									disabled: config === null || saving,
									placeholder: "留空则用默认 http://127.0.0.1:19998",
									onChange: (event) => setManagerUrl(event.target.value),
									"aria-label": "管理器地址"
								})]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "outline",
								disabled: config === null || saving,
								onClick: () => void save(),
								children: saving ? "保存中…" : "保存路径配置"
							})
						]
					}),
					config !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-settings-derived",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [
								"派生路径（来源：",
								config.sources.brainRoot,
								"）"
							] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-settings-derived-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "管理器脚本" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: config.scriptPath || "—" })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-settings-derived-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "launcher" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: config.launcherPath || "—" })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-settings-derived-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "pythonw" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: config.pythonw })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-settings-derived-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "配置文件" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: config.configFile })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-settings-derived-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "检查" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("code", { children: [
									"脚本 ",
									config.scriptExists ? "存在" : "缺失",
									" · launcher ",
									config.launcherPath !== "" && config.launcherExists ? "存在" : "缺失"
								] })]
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/settings/ThresholdSettings.tsx
		/**
		* 阈值设置：磁盘告警、定时任务过期、趋势告警三组，读写大脑侧配置。
		* 磁盘阈值保存后通过回调通知页面刷新顶部告警。
		*/
		/**
		* 渲染阈值设置分组。
		* @param props - 磁盘阈值回调与提示回调
		* @returns 分组元素
		*/
		function ThresholdSettings({ onDiskThresholdsChanged, onNotice, onError }) {
			const [warnInput, setWarnInput] = (0, react.useState)("");
			const [criticalInput, setCriticalInput] = (0, react.useState)("");
			const [failureInput, setFailureInput] = (0, react.useState)("");
			const [dbInput, setDbInput] = (0, react.useState)("");
			const [cronHoursInput, setCronHoursInput] = (0, react.useState)("");
			const [cronFactorInput, setCronFactorInput] = (0, react.useState)("");
			const [loaded, setLoaded] = (0, react.useState)(false);
			const [saving, setSaving] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				(async () => {
					try {
						const [summary, trend, cron] = await Promise.all([
							loadStorageSummary(),
							loadTrendThresholds(),
							loadCronThresholds()
						]);
						setWarnInput(String(summary.thresholds?.warn_gb ?? ""));
						setCriticalInput(String(summary.thresholds?.critical_percent ?? ""));
						const failure = trend.thresholds.failure_edges ?? trend.defaults.failure_edges;
						const db = trend.thresholds.db_size_mb ?? trend.defaults.db_size_mb;
						setFailureInput(failure === null || failure === void 0 ? "" : String(failure));
						setDbInput(db === null || db === void 0 ? "" : String(db));
						setCronHoursInput(String(cron.stale_hours));
						setCronFactorInput(String(cron.stale_factor));
						setLoaded(true);
					} catch (e) {
						onError?.(reasonOf(e));
					}
				})();
			}, []);
			const saveDisk = async () => {
				const warn = Number(warnInput);
				const critical = Number(criticalInput);
				if (!Number.isFinite(warn) || !Number.isFinite(critical)) {
					onError?.("磁盘阈值必须是数字");
					return;
				}
				setSaving("disk");
				try {
					const result = await saveStorageThresholds(warn, critical);
					if (!result.ok) {
						onError?.(result.error ?? "保存失败");
						return;
					}
					if (result.thresholds !== void 0) {
						setWarnInput(String(result.thresholds.warn_gb));
						setCriticalInput(String(result.thresholds.critical_percent));
						onDiskThresholdsChanged?.(result.thresholds);
					}
					onNotice?.("磁盘告警阈值已保存");
				} catch (e) {
					onError?.(reasonOf(e));
				} finally {
					setSaving(null);
				}
			};
			const saveCron = async () => {
				const hours = Number(cronHoursInput);
				const factor = Number(cronFactorInput);
				if (!Number.isFinite(hours) || !Number.isFinite(factor)) {
					onError?.("定时任务阈值必须是数字");
					return;
				}
				setSaving("cron");
				try {
					const result = await saveCronThresholds(hours, factor);
					if (!result.ok || result.thresholds === void 0) {
						onError?.(result.error ?? "保存失败");
						return;
					}
					setCronHoursInput(String(result.thresholds.stale_hours));
					setCronFactorInput(String(result.thresholds.stale_factor));
					onNotice?.("定时任务过期阈值已保存");
				} catch (e) {
					onError?.(reasonOf(e));
				} finally {
					setSaving(null);
				}
			};
			const saveTrend = async () => {
				const failure = Number(failureInput);
				const db = Number(dbInput);
				if (!Number.isFinite(failure) || !Number.isFinite(db)) {
					onError?.("趋势阈值必须是数字");
					return;
				}
				setSaving("trend");
				try {
					const first = await saveTrendThreshold("failure_edges", failure);
					if (!first.ok) {
						onError?.(first.error ?? "保存失败");
						return;
					}
					const second = await saveTrendThreshold("db_size_mb", db);
					if (!second.ok) {
						onError?.(second.error ?? "保存失败");
						return;
					}
					onNotice?.("趋势告警阈值已保存");
				} catch (e) {
					onError?.(reasonOf(e));
				} finally {
					setSaving(null);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsSection, {
					title: "磁盘告警",
					description: "可用空间低于 N GB 时顶部显示黄色提示；剩余占比低于 M% 时标红。",
					collapsible: true,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-settings-row",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [
								"可用 <",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "bc-settings-input",
									inputMode: "decimal",
									value: warnInput,
									disabled: !loaded,
									onChange: (event) => setWarnInput(event.target.value),
									"aria-label": "磁盘可用 GB 阈值"
								}),
								"GB"
							] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [
								"占比 <",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "bc-settings-input",
									inputMode: "decimal",
									value: criticalInput,
									disabled: !loaded,
									onChange: (event) => setCriticalInput(event.target.value),
									"aria-label": "磁盘剩余占比阈值"
								}),
								"%"
							] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "outline",
								disabled: !loaded || saving !== null,
								onClick: () => void saveDisk(),
								children: saving === "disk" ? "保存中…" : "保存磁盘阈值"
							})
						]
					})
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsSection, {
					title: "定时任务",
					description: "过期阈值 = max(兜底小时, 声明周期 × 倍数)；用于判断 cron 心跳是否过期。",
					collapsible: true,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-settings-row",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [
								"兜底 >",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "bc-settings-input",
									inputMode: "decimal",
									value: cronHoursInput,
									disabled: !loaded,
									onChange: (event) => setCronHoursInput(event.target.value),
									"aria-label": "定时任务过期小时"
								}),
								"小时"
							] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: ["周期 ×", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								className: "bc-settings-input",
								inputMode: "decimal",
								value: cronFactorInput,
								disabled: !loaded,
								onChange: (event) => setCronFactorInput(event.target.value),
								"aria-label": "定时任务周期倍数"
							})] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "outline",
								disabled: !loaded || saving !== null,
								onClick: () => void saveCron(),
								children: saving === "cron" ? "保存中…" : "保存定时任务阈值"
							})
						]
					})
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsSection, {
					title: "趋势告警",
					description: "趋势图超过阈值时画告警线：失败边数与数据库大小（MB）。",
					collapsible: true,
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-settings-row",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: ["失败边 ≥", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
								className: "bc-settings-input",
								inputMode: "numeric",
								value: failureInput,
								disabled: !loaded,
								onChange: (event) => setFailureInput(event.target.value),
								"aria-label": "失败边数阈值"
							})] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", { children: [
								"库大小 ≥",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "bc-settings-input",
									inputMode: "numeric",
									value: dbInput,
									disabled: !loaded,
									onChange: (event) => setDbInput(event.target.value),
									"aria-label": "数据库大小阈值"
								}),
								"MB"
							] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "outline",
								disabled: !loaded || saving !== null,
								onClick: () => void saveTrend(),
								children: saving === "trend" ? "保存中…" : "保存趋势阈值"
							})
						]
					})
				})
			] });
		}
		//#endregion
		//#region src/ui/settings/LogSettings.tsx
		/**
		* 日志设置：默认行数、默认级别、启动时是否展开上次日志（均存 localStorage）。
		*/
		/**
		* 渲染日志设置分组。
		* @param props - 提示回调
		* @returns 分组元素
		*/
		function LogSettings({ onNotice }) {
			const [logLines, setLogLines] = (0, react.useState)(() => loadPrefs().logLines);
			const [logLevel, setLogLevel] = (0, react.useState)(() => loadPrefs().logLevel);
			const [lastLogUnit, setLastLogUnit] = (0, react.useState)(() => loadPrefs().lastLogUnit);
			const [logDockOpen, setLogDockOpen] = (0, react.useState)(() => loadPrefs().logDockOpen);
			(0, react.useEffect)(() => subscribePrefs((prefs) => {
				setLastLogUnit(prefs.lastLogUnit);
				setLogDockOpen(prefs.logDockOpen);
			}), []);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(SettingsSection, {
				title: "日志",
				description: "日志 dock 的默认行数与级别过滤；打开日志时生效。",
				collapsible: true,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-settings-row",
					children: [LOG_LINE_OPTIONS.map((lines) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: logLines === lines ? "outline" : "ghost",
						onClick: () => {
							setLogLines(savePrefs({ logLines: lines }).logLines);
							onNotice?.(`日志行数已改为 ${lines}`);
						},
						children: [lines, " 行"]
					}, lines)), LOG_LEVELS.map(([key, label]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: logLevel === key ? "outline" : "ghost",
						onClick: () => {
							setLogLevel(savePrefs({ logLevel: key }).logLevel);
							onNotice?.(`日志级别已改为 ${label}`);
						},
						children: label
					}, key))]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-settings-row",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["启动时展开上次日志：", lastLogUnit !== "" ? lastLogUnit : "（还没有记录）"] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: logDockOpen ? "outline" : "ghost",
						onClick: () => {
							const next = savePrefs({ logDockOpen: !logDockOpen });
							setLogDockOpen(next.logDockOpen);
							onNotice?.(next.logDockOpen ? "启动时会自动展开上次日志" : "启动时不再自动展开日志");
						},
						children: logDockOpen ? "已开启" : "已关闭"
					})]
				})]
			});
		}
		//#endregion
		//#region src/ui/settings/GroupOrderSettings.tsx
		/**
		* 分组顺序：按 /units 返回的分组拉列表，↑↓ 调整后存 localStorage。
		*/
		/**
		* 渲染分组顺序设置分组。
		* @param props - 提示回调
		* @returns 分组元素
		*/
		function GroupOrderSettings({ onNotice }) {
			const [groupOrder, setGroupOrder] = (0, react.useState)([]);
			(0, react.useEffect)(() => {
				(async () => {
					try {
						const answer = await jget("/units");
						const names = Array.from(new Set(answer.units.map((unit) => unit.group)));
						const preferred = loadPrefs().groupOrder;
						setGroupOrder([...preferred.filter((name) => names.includes(name)), ...names.filter((name) => !preferred.includes(name))]);
					} catch {}
				})();
			}, []);
			const move = (index, offset) => {
				const target = index + offset;
				const next = [...groupOrder];
				const current = next[index];
				const other = next[target];
				if (current === void 0 || other === void 0) return;
				next[target] = current;
				next[index] = other;
				setGroupOrder(savePrefs({ groupOrder: next }).groupOrder);
				onNotice?.("分组顺序已保存");
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsSection, {
				title: "分组顺序",
				description: "调整首页服务分组的先后；顺序保存在本机浏览器。",
				collapsible: true,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-settings-order",
					children: [groupOrder.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "bc-index-note",
						children: "还没有分组数据（管理器不可用？）"
					}), groupOrder.map((name, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-settings-order-row",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "bc-settings-order-name",
								children: name
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "ghost",
								"aria-label": `上移 ${name}`,
								disabled: index === 0,
								onClick: () => move(index, -1),
								children: "↑"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "ghost",
								"aria-label": `下移 ${name}`,
								disabled: index === groupOrder.length - 1,
								onClick: () => move(index, 1),
								children: "↓"
							})
						]
					}, name))]
				})
			});
		}
		//#endregion
		//#region src/ui/SettingsPage.tsx
		/**
		* 设置页：阈值、路径、界面、日志、分组顺序的入口。
		*
		* 各分组做成自包含组件（自己加载/保存），本页只负责布局、全局提示与返回。
		*/
		/**
		* 渲染设置页。
		* @param props - 返回回调与磁盘阈值回传
		* @returns 设置页元素
		*/
		function SettingsPage({ onBack, onDiskThresholdsChanged }) {
			const [error, setError] = (0, react.useState)(null);
			const [notice, setNotice] = (0, react.useState)(null);
			const [refreshSeconds, setRefreshSeconds] = (0, react.useState)(() => loadPrefs().refreshSeconds);
			const notify = (message) => {
				setError(null);
				setNotice(message);
			};
			const fail = (message) => {
				setNotice(null);
				setError(message);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-settings",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-settings-head",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: "设置" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", { children: "阈值保存在大脑侧，改完立即生效，不需要重启服务。" })] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
							size: "sm",
							variant: "ghost",
							onClick: onBack,
							children: "返回面板"
						})]
					}),
					error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-error",
						children: error
					}),
					notice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-settings-notice",
						role: "status",
						children: notice
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PathSettings, {
						onNotice: notify,
						onError: fail
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ThresholdSettings, {
						onDiskThresholdsChanged,
						onNotice: notify,
						onError: fail
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsSection, {
						title: "界面",
						description: "主面板自动刷新间隔。保存在本机浏览器（localStorage），不写大脑。",
						collapsible: true,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "bc-settings-row",
							children: REFRESH_OPTIONS.map((seconds) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Button, {
								size: "sm",
								variant: refreshSeconds === seconds ? "outline" : "ghost",
								onClick: () => {
									setRefreshSeconds(savePrefs({ refreshSeconds: seconds }).refreshSeconds);
									notify(`刷新间隔已改为 ${seconds} 秒`);
								},
								children: [seconds, " 秒"]
							}, seconds))
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(LogSettings, { onNotice: notify }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(GroupOrderSettings, { onNotice: notify })
				]
			});
		}
		//#endregion
		//#region src/ui/download.ts
		/**
		* 浏览器下载工具：统一 Blob / 直链两种下载，避免各对话框重复写 anchor 逻辑。
		*/
		/** 触发一次文本文件下载。 */
		function downloadText(filename, text, mime) {
			const blob = new Blob([text], { type: `${mime};charset=utf-8` });
			const url = URL.createObjectURL(blob);
			try {
				downloadUrl(url, filename);
			} finally {
				URL.revokeObjectURL(url);
			}
		}
		/** 触发一次 CSV 下载（自动拼接表头与行）。 */
		function downloadCsv(filename, header, rows) {
			downloadText(filename, `${[header.join(","), ...rows.map((row) => row.map((cell) => String(cell)).join(","))].join("\n")}\n`, "text/csv");
		}
		/** 触发一次 JSON 下载（两空格缩进，便于阅读）。 */
		function downloadJson(filename, value) {
			downloadText(filename, `${JSON.stringify(value, null, 2)}\n`, "application/json");
		}
		/** 用 anchor 触发下载一个 URL（blob: 或 http(s):）。 */
		function downloadUrl(url, filename) {
			const anchor = document.createElement("a");
			anchor.href = url;
			anchor.download = filename;
			document.body.appendChild(anchor);
			anchor.click();
			anchor.remove();
		}
		/** 当前日期，格式 YYYY-MM-DD（用于文件名）。 */
		function todayStamp() {
			return (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
		}
		//#endregion
		//#region src/ui/IconButton.tsx
		/**
		* 渲染一个图标按钮。
		* @param props - 动作名、图标与回调
		* @returns 按钮元素（包在悬停提示里）
		*/
		function IconButton({ label, icon: Glyph, variant = "ghost", danger = false, disabled = false, busy = false, active = false, onClick }) {
			const text = busy ? `${label}中…` : label;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tooltip, {
				label: text,
				side: "bottom",
				delayMs: 400,
				portal: true,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant,
					className: `bc-icon-btn${danger ? " bc-danger" : ""}`,
					"aria-label": text,
					"aria-busy": busy || void 0,
					"aria-pressed": active || void 0,
					disabled: disabled || busy,
					onClick,
					icon: busy ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StateDot, {
						state: "ongoing",
						size: 12
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Glyph, { size: 16 })
				})
			});
		}
		//#endregion
		//#region src/ui/graph/api.ts
		/** 同源图谱代理请求。 */
		async function graphGet(path, params) {
			const query = new URLSearchParams(Object.entries(params).map(([key, value]) => [key, String(value)]));
			const response = await fetch(`/brain-console/api/graph/${path}?${query.toString()}`, { headers: { Accept: "application/json" } });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			return await response.json();
		}
		/**
		* 拉取全局采样图。
		* @param maxEdges - 采样边上限
		* @param maxNodes - 采样节点上限
		* @param minWeight - 最小边权
		*/
		const loadGraphSample = (maxEdges, maxNodes, minWeight) => graphGet("sample", {
			max_edges: maxEdges,
			max_nodes: maxNodes,
			min_weight: minWeight
		});
		/** 搜索节点：结果可能缺 degree，补 1 供布局使用。 */
		const searchGraphNodes = async (query, limit = 12) => {
			return ((await graphGet("search", {
				q: query,
				limit
			})).nodes ?? []).map((node) => ({
				...node,
				degree: typeof node.degree === "number" ? node.degree : 1
			}));
		};
		/**
		* 从某个节点展开邻居。
		* @param concept - 起始节点 id
		* @param depth - 跳数
		* @param maxEdges - 边上限
		*/
		const loadGraphNeighbors = (concept, depth = 1, maxEdges = 40) => graphGet("neighbors", {
			concept,
			depth,
			max_edges: maxEdges,
			min_weight: .1
		});
		//#endregion
		//#region src/ui/graph/canvas.ts
		/**
		* 把 canvas 的像素尺寸对齐到 CSS 尺寸与设备像素比。
		* @param canvas - 目标画布
		* @param width - CSS 宽度
		* @param height - CSS 高度
		* @param viewRef - 当前视口引用
		* @param dpr - 设备像素比
		*/
		function alignCanvas(canvas, width, height, viewRef, dpr = window.devicePixelRatio || 1) {
			viewRef.current = {
				width,
				height
			};
			canvas.width = Math.max(1, Math.round(width * dpr));
			canvas.height = Math.max(1, Math.round(height * dpr));
			canvas.style.width = `${width}px`;
			canvas.style.height = `${height}px`;
		}
		//#endregion
		//#region src/ui/graph/camera.ts
		/** 世界坐标 → 屏幕坐标。 */
		function worldToScreen(camera, x, y, view) {
			return {
				x: (x - camera.x) * camera.zoom + view.width / 2,
				y: (y - camera.y) * camera.zoom + view.height / 2
			};
		}
		/** 屏幕坐标 → 世界坐标。 */
		function screenToWorld(camera, x, y, view) {
			return {
				x: (x - view.width / 2) / camera.zoom + camera.x,
				y: (y - view.height / 2) / camera.zoom + camera.y
			};
		}
		/** 围绕屏幕某点缩放（光标位置保持不动）。 */
		function zoomAt(camera, sx, sy, factor, view) {
			const nextZoom = Math.min(4, Math.max(.08, camera.zoom * factor));
			const anchor = screenToWorld(camera, sx, sy, view);
			return {
				zoom: nextZoom,
				x: anchor.x - (sx - view.width / 2) / nextZoom,
				y: anchor.y - (sy - view.height / 2) / nextZoom
			};
		}
		/** 按屏幕像素平移。 */
		function panBy(camera, dx, dy) {
			return {
				zoom: camera.zoom,
				x: camera.x - dx / camera.zoom,
				y: camera.y - dy / camera.zoom
			};
		}
		/** 按节点包围盒 fit 出初始相机。 */
		function fitCamera(nodes, view, padding = 70) {
			if (nodes.length === 0) return {
				x: 0,
				y: 0,
				zoom: 1
			};
			const xs = nodes.map((node) => node.x).sort((a, b) => a - b);
			const ys = nodes.map((node) => node.y).sort((a, b) => a - b);
			const low = Math.floor(xs.length * .02);
			const high = Math.max(low, Math.ceil(xs.length * .98) - 1);
			const minX = xs[low] ?? -1;
			const maxX = xs[high] ?? 1;
			const minY = ys[low] ?? -1;
			const maxY = ys[high] ?? 1;
			const spanX = Math.max(1, maxX - minX);
			const spanY = Math.max(1, maxY - minY);
			const zoom = Math.min(1.2, Math.max(.12, Math.min((view.width - padding * 2) / spanX, (view.height - padding * 2) / spanY)));
			return {
				x: (minX + maxX) / 2,
				y: (minY + maxY) / 2,
				zoom
			};
		}
		/** 相机是否有效（防止 NaN 传入 canvas）。 */
		function cameraUsable(camera) {
			return Number.isFinite(camera.x) && Number.isFinite(camera.y) && Number.isFinite(camera.zoom) && camera.zoom > 0;
		}
		//#endregion
		//#region src/ui/graph/render.ts
		/** 读取当前主题色，缺省时回退到深色面板的安全色。 */
		function readGraphPalette() {
			const style = getComputedStyle(document.documentElement);
			const token = (name, fallback) => {
				const value = style.getPropertyValue(name).trim();
				return value.length === 0 ? fallback : value;
			};
			return {
				edge: token("--dsw-alias-border-l2", "#3a3a42"),
				edgeActive: token("--dsw-alias-brand-primary", "#4d6bfe"),
				nodeConcept: token("--dsw-alias-brand-primary", "#7aa2ff"),
				nodeNote: token("--dsw-alias-label-secondary", "#c8c8d0"),
				nodeCode: token("--dsw-alias-state-success-primary", "#3fb950"),
				nodeOther: token("--dsw-alias-state-warning-primary", "#d29922"),
				label: token("--dsw-alias-label-secondary", "#b6b6bd"),
				labelActive: token("--dsw-alias-label-primary", "#e8e8ea"),
				ring: token("--dsw-alias-label-primary", "#e8e8ea")
			};
		}
		/** 节点半径（世界单位），对齐 Obsidian：max(8, min(3√(degree+1), 30))。 */
		function nodeRadius(degree) {
			return Math.max(8, Math.min(3 * Math.sqrt(degree + 1), 30));
		}
		/** 按节点类型取颜色。 */
		function nodeColor(type, palette) {
			if (type === "concept") return palette.nodeConcept;
			if (type === "note") return palette.nodeNote;
			if (type === "code") return palette.nodeCode;
			return palette.nodeOther;
		}
		/**
		* 把布局画到 canvas。
		* @param canvas - 目标画布
		* @param layout - 力导向布局
		* @param options - 相机、视口、悬停与主题色
		*/
		function drawGraph(canvas, layout, options) {
			const ctx = canvas.getContext("2d");
			if (ctx === null) return;
			const { camera, view, hoveredId, selectedId, palette, dpr } = options;
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.clearRect(0, 0, view.width, view.height);
			const points = [];
			for (const node of layout.nodes) points.push(worldToScreen(camera, node.x, node.y, view));
			const hovered = hoveredId === null ? -1 : layout.nodes.findIndex((node) => node.id === hoveredId);
			const selected = selectedId === null ? -1 : layout.nodes.findIndex((node) => node.id === selectedId);
			const hoveredLinks = /* @__PURE__ */ new Set();
			if (hovered >= 0) layout.links.forEach((link, index) => {
				if (link.source === hovered || link.target === hovered) hoveredLinks.add(index);
			});
			for (const [index, link] of layout.links.entries()) {
				const a = points[link.source];
				const b = points[link.target];
				if (a === void 0 || b === void 0) continue;
				const active = hoveredLinks.has(index);
				ctx.globalAlpha = active ? .9 : Math.min(.6, .12 + link.weight * .3);
				ctx.strokeStyle = active ? palette.edgeActive : palette.edge;
				ctx.lineWidth = active ? 1.5 : .7;
				ctx.beginPath();
				ctx.moveTo(a.x, a.y);
				ctx.lineTo(b.x, b.y);
				ctx.stroke();
			}
			ctx.globalAlpha = 1;
			ctx.font = "11px -apple-system, BlinkMacSystemFont, \"Segoe UI\", sans-serif";
			ctx.textAlign = "center";
			ctx.textBaseline = "top";
			const labels = [];
			for (const [index, node] of layout.nodes.entries()) {
				const point = points[index];
				if (point === void 0) continue;
				const radius = Math.max(1.5, Math.min(nodeRadius(node.degree) * camera.zoom * .3, 9));
				if (point.x < -30 || point.y < -30 || point.x > view.width + 30 || point.y > view.height + 30) continue;
				ctx.globalAlpha = 1;
				ctx.fillStyle = nodeColor(node.type, palette);
				ctx.beginPath();
				ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
				ctx.fill();
				if (index === hovered || index === selected) {
					ctx.strokeStyle = index === selected ? palette.nodeConcept : palette.ring;
					ctx.lineWidth = index === selected ? 2 : 1.6;
					ctx.beginPath();
					ctx.arc(point.x, point.y, radius + (index === selected ? 2 : 0), 0, Math.PI * 2);
					ctx.stroke();
				}
				if (index === hovered || node.degree >= 18 && camera.zoom >= .4) labels.push({
					x: point.x,
					y: point.y + radius + 3,
					text: node.id,
					active: index === hovered
				});
			}
			const placed = [];
			for (const label of labels) {
				const text = label.text.length > 34 ? `${label.text.slice(0, 33)}…` : label.text;
				const width = Math.min(text.length, 34) * 6.4 + 8;
				const rect = {
					x1: label.x - width / 2,
					x2: label.x + width / 2,
					y1: label.y,
					y2: label.y + 14
				};
				if (!label.active) {
					if (placed.length >= 24) break;
					if (placed.some((other) => !(rect.x2 < other.x1 || rect.x1 > other.x2 || rect.y2 < other.y1 || rect.y1 > other.y2))) continue;
				}
				placed.push(rect);
				ctx.globalAlpha = label.active ? 1 : .75;
				ctx.fillStyle = label.active ? palette.labelActive : palette.label;
				ctx.fillText(text, label.x, label.y);
			}
			ctx.globalAlpha = 1;
		}
		/** 找屏幕坐标附近最近的节点。 */
		function hitTest(layout, camera, view, sx, sy) {
			let best = null;
			let bestDistance = Infinity;
			for (const node of layout.nodes) {
				const point = worldToScreen(camera, node.x, node.y, view);
				const radius = Math.max(6, nodeRadius(node.degree) * camera.zoom + 4);
				const distance = Math.hypot(point.x - sx, point.y - sy);
				if (distance <= radius && distance < bestDistance) {
					bestDistance = distance;
					best = {
						id: node.id,
						type: "",
						label: node.id,
						degree: node.degree
					};
				}
			}
			return best;
		}
		//#endregion
		//#region src/ui/graph/simulation.ts
		const CHARGE = -900;
		const LINK_DISTANCE = 220;
		const CENTER_STRENGTH = .01;
		const VELOCITY_DECAY = .6;
		const ALPHA_DECAY = 1 - Math.pow(.001, 1 / 300);
		const MIN_DISTANCE_SQ = 900;
		/** 初始种子：度数最高的节点居中，其余按黄金角螺旋铺开。 */
		function seedPosition(index, degree, maxDegree) {
			if (degree === maxDegree && index === 0) return {
				x: 0,
				y: 0
			};
			const radius = 45 * Math.sqrt(index + 1);
			const angle = index * 2.399963229728653;
			return {
				x: Math.cos(angle) * radius,
				y: Math.sin(angle) * radius
			};
		}
		/** 力导向布局实例。 */
		var ForceLayout = class {
			nodes;
			links;
			alpha = 1;
			/**
			* 构建布局。
			* @param graphNodes - 节点
			* @param graphEdges - 边
			* @param previous - 已存在节点的坐标（展开时保持稳定）
			*/
			constructor(graphNodes, graphEdges, previous = /* @__PURE__ */ new Map()) {
				const maxDegree = Math.max(1, ...graphNodes.map((node) => node.degree));
				const index = /* @__PURE__ */ new Map();
				this.nodes = graphNodes.map((node, position) => {
					index.set(node.id, position);
					const known = previous.get(node.id);
					const seed = seedPosition(position, node.degree, maxDegree);
					return {
						id: node.id,
						type: node.type,
						x: known?.x ?? seed.x,
						y: known?.y ?? seed.y,
						vx: 0,
						vy: 0,
						degree: node.degree
					};
				});
				this.links = [];
				for (const edge of graphEdges) {
					const source = index.get(edge.source);
					const target = index.get(edge.target);
					if (source === void 0 || target === void 0 || source === target) continue;
					this.links.push({
						source,
						target,
						weight: edge.weight
					});
				}
			}
			/** 推进一步。 */
			tick() {
				const { nodes, links } = this;
				const n = nodes.length;
				const alpha = this.alpha;
				for (let i = 0; i < n; i += 1) {
					const a = nodes[i];
					if (a === void 0) continue;
					for (let j = i + 1; j < n; j += 1) {
						const b = nodes[j];
						if (b === void 0) continue;
						let dx = a.x - b.x;
						let dy = a.y - b.y;
						if (dx === 0 && dy === 0) {
							dx = ((i * 13 + j * 7) % 17 - 8) * .01;
							dy = ((i * 11 + j * 5) % 19 - 9) * .01;
						}
						const distanceSq = Math.max(dx * dx + dy * dy, MIN_DISTANCE_SQ);
						const strength = CHARGE * alpha / distanceSq;
						a.vx += dx * strength;
						a.vy += dy * strength;
						b.vx -= dx * strength;
						b.vy -= dy * strength;
					}
				}
				for (const link of links) {
					const a = nodes[link.source];
					const b = nodes[link.target];
					if (a === void 0 || b === void 0) continue;
					let dx = b.x - a.x;
					let dy = b.y - a.y;
					let distance = Math.sqrt(dx * dx + dy * dy);
					if (distance < 1) {
						dx = .01;
						dy = .01;
						distance = Math.SQRT2 * .01;
					}
					const strength = .15 * alpha / Math.min(a.degree, b.degree, 6);
					const force = (distance - LINK_DISTANCE) / distance * strength;
					a.vx += dx * force;
					a.vy += dy * force;
					b.vx -= dx * force;
					b.vy -= dy * force;
				}
				for (const node of nodes) {
					node.vx += -node.x * CENTER_STRENGTH * alpha;
					node.vy += -node.y * CENTER_STRENGTH * alpha;
					node.vx = Math.max(-30, Math.min(30, node.vx * VELOCITY_DECAY));
					node.vy = Math.max(-30, Math.min(30, node.vy * VELOCITY_DECAY));
					node.x = Math.max(-5e3, Math.min(5e3, node.x + node.vx));
					node.y = Math.max(-5e3, Math.min(5e3, node.y + node.vy));
				}
				for (let i = 0; i < n; i += 1) {
					const a = nodes[i];
					if (a === void 0) continue;
					const radiusA = Math.max(24, Math.min(3 * Math.sqrt(a.degree + 1), 30) * 1.5);
					for (let j = i + 1; j < n; j += 1) {
						const b = nodes[j];
						if (b === void 0) continue;
						const minDistance = radiusA + Math.max(24, Math.min(3 * Math.sqrt(b.degree + 1), 30) * 1.5);
						let dx = b.x - a.x;
						let dy = b.y - a.y;
						let distance = Math.sqrt(dx * dx + dy * dy);
						if (distance >= minDistance) continue;
						if (distance < .01) {
							dx = .01;
							dy = .01;
							distance = Math.SQRT2 * .01;
						}
						const push = (minDistance - distance) / distance;
						a.x -= dx * push * .5;
						a.y -= dy * push * .5;
						b.x += dx * push * .5;
						b.y += dy * push * .5;
					}
				}
				this.alpha *= 1 - ALPHA_DECAY;
			}
			/** 当前是否还需要继续迭代。 */
			isCooling() {
				return this.alpha > .01;
			}
			/** 导出坐标（供展开时复用）。 */
			positions() {
				return new Map(this.nodes.map((node) => [node.id, {
					x: node.x,
					y: node.y
				}]));
			}
		};
		//#endregion
		//#region src/ui/graph/theme.ts
		/** 图谱共享的节点类型标签与颜色分桶。 */
		/** 类型筛选/图例顺序。 */
		const TYPE_ITEMS = [
			{
				key: "concept",
				label: "概念"
			},
			{
				key: "note",
				label: "笔记"
			},
			{
				key: "code",
				label: "代码"
			},
			{
				key: "other",
				label: "其他"
			}
		];
		/** 类型的中文标签；未知类型原样返回。 */
		function typeLabel(type) {
			return TYPE_ITEMS.find((item) => item.key === type)?.label ?? type;
		}
		/** 把节点类型折进四个筛选桶。 */
		function typeBucket(type) {
			if (type === "concept" || type === "note" || type === "code") return type;
			return "other";
		}
		//#endregion
		//#region src/ui/graph/GraphCanvas.tsx
		/** 图谱画布：canvas、指针/滚轮事件、悬停标签与展开提示。 */
		/**
		* 渲染图谱画布与交互层。
		* @param props - 画布引用、数据与事件回调
		* @returns 画布容器
		*/
		function GraphCanvas(props) {
			const { canvasRef, wrapRef, nodes, edges, zoomLabel, selectedId, hoveredId, hoverPoint, expanding, hint, hitTestAt, onPan, onHover, onPick, onWheel } = props;
			const dragRef = (0, react.useRef)(null);
			(0, react.useEffect)(() => {
				const canvas = canvasRef.current;
				if (canvas === null) return;
				const handler = (event) => {
					event.preventDefault();
					const rect = canvas.getBoundingClientRect();
					onWheel({
						x: event.clientX - rect.left,
						y: event.clientY - rect.top
					}, Math.pow(1.0015, -event.deltaY));
				};
				canvas.addEventListener("wheel", handler, { passive: false });
				return () => canvas.removeEventListener("wheel", handler);
			}, [canvasRef, onWheel]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-graph-canvas-wrap",
				ref: wrapRef,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("canvas", {
						ref: canvasRef,
						className: "bc-graph-canvas",
						"data-nodes": nodes,
						"data-edges": edges,
						"data-zoom": zoomLabel.toFixed(2),
						"data-selected": selectedId ?? "",
						onPointerDown: (event) => {
							event.currentTarget.setPointerCapture(event.pointerId);
							dragRef.current = {
								x: event.clientX,
								y: event.clientY,
								moved: false
							};
						},
						onPointerMove: (event) => {
							const drag = dragRef.current;
							const canvas = event.currentTarget;
							if (drag !== null) {
								const dx = event.clientX - drag.x;
								const dy = event.clientY - drag.y;
								if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
								drag.x = event.clientX;
								drag.y = event.clientY;
								onPan(dx, dy);
								return;
							}
							const rect = canvas.getBoundingClientRect();
							const point = {
								x: event.clientX - rect.left,
								y: event.clientY - rect.top
							};
							const hit = hitTestAt(point.x, point.y);
							onHover(hit, hit === null ? null : point);
						},
						onPointerUp: (event) => {
							const drag = dragRef.current;
							dragRef.current = null;
							if (drag === null || drag.moved) return;
							const rect = event.currentTarget.getBoundingClientRect();
							const hit = hitTestAt(event.clientX - rect.left, event.clientY - rect.top);
							if (hit !== null) onPick(hit);
						},
						onPointerLeave: () => onHover(null, null)
					}),
					expanding !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-graph-expanding",
						children: [
							"正在展开 ",
							expanding,
							"…"
						]
					}),
					hoveredId !== null && hoverPoint !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-graph-tooltip",
						style: {
							left: hoverPoint.x + 12,
							top: hoverPoint.y + 12
						},
						children: hoveredId
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-graph-hint",
						children: hint
					})
				]
			});
		}
		//#endregion
		//#region src/ui/graph/GraphSidebar.tsx
		/** 图谱侧栏：选中节点详情、高度数节点与图例。 */
		/**
		* 渲染图谱侧栏。
		* @param props - 选中节点与高度数列表
		* @returns 侧栏元素
		*/
		function GraphSidebar(props) {
			const { selectedNode, onExpandSelected, onCenterSelected, sortedNodes, onSelectNode, palette } = props;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("aside", {
				className: "bc-graph-side",
				children: [
					selectedNode !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-graph-selected",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-graph-selected-title",
								children: "已选中"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-graph-selected-id",
								title: selectedNode.id,
								children: selectedNode.id
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-graph-selected-meta",
								children: [
									"类型 ",
									typeLabel(selectedNode.type),
									" · 度数 ",
									selectedNode.degree
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-graph-selected-actions",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									onClick: onExpandSelected,
									children: "展开邻居"
								}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									onClick: onCenterSelected,
									children: "居中"
								})]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h3", { children: "高度数节点" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-graph-node-list",
						children: sortedNodes.map((node) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: "bc-graph-node-btn",
							title: node.id,
							onClick: () => onSelectNode(node),
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "bc-graph-node-label",
								children: node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "bc-graph-node-degree",
								children: node.degree
							})]
						}, node.id))
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-graph-legend",
						children: TYPE_ITEMS.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "bc-graph-legend-item",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "bc-graph-dot",
								style: { background: nodeColor(typeBucket(item.key), palette) }
							}), item.label]
						}, item.key))
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
						className: "bc-index-note",
						children: "点击圆点或左侧节点展开邻居；滚轮缩放，拖拽平移。"
					})
				]
			});
		}
		//#endregion
		//#region src/ui/graph/icons.tsx
		/** 图谱工具栏用的小图标（24 viewBox、stroke 1.7，与设置齿轮同规格）。 */
		/** 搜索放大镜。 */
		function SearchIcon({ size = 14 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: "11",
					cy: "11",
					r: "6.2"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m16 16 4.2 4.2" })]
			});
		}
		/** 放大。 */
		function ZoomInIcon({ size = 16 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: "10.5",
					cy: "10.5",
					r: "6"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m15.2 15.2 4.6 4.6M10.5 8v5M8 10.5h5" })]
			});
		}
		/** 缩小。 */
		function ZoomOutIcon({ size = 16 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: "10.5",
					cy: "10.5",
					r: "6"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m15.2 15.2 4.6 4.6M8 10.5h5" })]
			});
		}
		/** 重置视图。 */
		function ResetIcon({ size = 16 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 12a8 8 0 1 0 2.5-5.8" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 4v4.5h4.5" })]
			});
		}
		/** 筛选漏斗。 */
		function FilterIcon({ size = 14 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M4 5h16l-6.2 7.3v5.2L10 20v-7.7z" })
			});
		}
		/** 侧栏开关（左侧面板）。 */
		function PanelIcon({ size = 16 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
					x: "3.5",
					y: "4.5",
					width: "17",
					height: "15",
					rx: "2.5"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M9.5 4.5v15" })]
			});
		}
		//#endregion
		//#region src/ui/graph/GraphToolbar.tsx
		/** 图谱工具栏：搜索、采样密度、权重、缩放与类型/网络过滤。 */
		const DENSITIES = [
			600,
			1e3,
			1500,
			2e3
		];
		/**
		* 渲染图谱工具栏。
		* @param props - 搜索、采样与过滤状态
		* @returns 工具栏元素
		*/
		function GraphToolbar(props) {
			const { density, onDensity, minWeight, onMinWeight, zoomLabel, onZoomIn, onZoomOut, onResetView, searchQuery, onSearchQuery, searchResults, searching, onPickSearch, networks, selectedNetworks, onToggleNetwork, selectedTypes, onToggleType } = props;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "bc-graph-toolbar",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-graph-toolbar-row",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-graph-search",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "bc-graph-search-icon",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SearchIcon, { size: 14 })
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									className: "bc-graph-search-input",
									placeholder: "搜索节点（概念 / 笔记 / 代码）",
									"aria-label": "搜索节点",
									value: searchQuery,
									onChange: (event) => onSearchQuery(event.target.value)
								}),
								searching && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "bc-graph-value",
									children: "搜索中…"
								}),
								searchQuery.trim() !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "bc-graph-search-results",
									children: [searchResults.length === 0 && !searching && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: "bc-graph-search-empty",
										children: "没有匹配"
									}), searchResults.map((node) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
										type: "button",
										className: "bc-graph-search-item",
										title: node.id,
										onClick: () => onPickSearch(node),
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: node.label }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: "bc-graph-node-degree",
											children: node.type
										})]
									}, node.id))]
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: "bc-graph-control",
							children: ["密度", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("select", {
								className: "bc-graph-select",
								value: density,
								"aria-label": "采样密度",
								onChange: (event) => onDensity(Number(event.target.value)),
								children: DENSITIES.map((value) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("option", {
									value,
									children: [value, " 边"]
								}, value))
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
							className: "bc-graph-control",
							children: [
								"权重",
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "range",
									min: "0.05",
									max: "1",
									step: "0.05",
									value: minWeight,
									"aria-label": "最小权重",
									onChange: (event) => onMinWeight(Number(event.target.value))
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "bc-graph-value",
									children: minWeight.toFixed(2)
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
							className: "bc-graph-filter-menu",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("summary", {
								className: "bc-graph-chip",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(FilterIcon, { size: 13 }),
									"筛选",
									selectedTypes.size + selectedNetworks.size > 0 ? ` (${selectedTypes.size + selectedNetworks.size})` : ""
								]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-graph-filter-panel",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-graph-filter-label",
										children: "类型"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: "bc-graph-filter-chips",
										children: TYPE_ITEMS.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: "bc-graph-chip",
											"data-active": selectedTypes.has(item.key) || void 0,
											onClick: () => onToggleType(item.key),
											children: item.label
										}, item.key))
									}),
									networks.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-graph-filter-label",
										children: "网络"
									}),
									networks.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: "bc-graph-filter-chips",
										children: networks.map((network) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
											type: "button",
											className: "bc-graph-chip",
											"data-active": selectedNetworks.has(network) || void 0,
											onClick: () => onToggleNetwork(network),
											children: network
										}, network))
									})
								]
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-graph-zoom",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "bc-graph-value",
									children: [zoomLabel.toFixed(2), "×"]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
									label: "缩小",
									icon: ZoomOutIcon,
									onClick: onZoomOut
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
									label: "放大",
									icon: ZoomInIcon,
									onClick: onZoomIn
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
									label: "重置视图",
									icon: ResetIcon,
									onClick: onResetView
								})
							]
						})
					]
				})
			});
		}
		//#endregion
		//#region src/ui/graph/useGraphCamera.ts
		/** 图谱相机状态：refs、缩放标签与常用取景动作；用户操作后停止自动 fit。 */
		/**
		* 管理图谱相机。
		* @param draw - 相机变化后的重绘回调（通过 ref 转发，避免循环依赖）
		* @returns 相机状态与动作
		*/
		function useGraphCamera(draw) {
			const cameraRef = (0, react.useRef)({
				x: 0,
				y: 0,
				zoom: 1
			});
			const viewRef = (0, react.useRef)({
				width: 800,
				height: 520
			});
			const userRef = (0, react.useRef)(false);
			const [zoomLabel, setZoomLabel] = (0, react.useState)(1);
			const update = (0, react.useCallback)((next, user = false) => {
				if (!cameraUsable(next)) return;
				if (user) userRef.current = true;
				cameraRef.current = next;
				setZoomLabel(next.zoom);
				draw();
			}, [draw]);
			return {
				cameraRef,
				viewRef,
				userRef,
				zoomLabel,
				update,
				fit: (0, react.useCallback)((nodes) => {
					update(fitCamera(nodes, viewRef.current));
				}, [update]),
				reset: (0, react.useCallback)((nodes) => {
					userRef.current = false;
					update(fitCamera(nodes, viewRef.current));
				}, [update]),
				zoomBy: (0, react.useCallback)((factor) => {
					update(zoomAt(cameraRef.current, viewRef.current.width / 2, viewRef.current.height / 2, factor, viewRef.current), true);
				}, [update]),
				pan: (0, react.useCallback)((dx, dy) => {
					update(panBy(cameraRef.current, dx, dy), true);
				}, [update]),
				zoomAtPoint: (0, react.useCallback)((x, y, factor) => {
					update(zoomAt(cameraRef.current, x, y, factor, viewRef.current), true);
				}, [update])
			};
		}
		//#endregion
		//#region src/ui/graph/useGraphSample.ts
		/**
		* 图谱数据：全局采样加载与邻居展开合并。
		*/
		/** 合并展开结果：节点按 id 去重，边按无向对去重，并按边重算度数。 */
		function mergeGraph(current, neighbors) {
			const seenNode = new Set(current.nodes.map((node) => node.id));
			const nodes = [...current.nodes];
			for (const node of neighbors.nodes) if (!seenNode.has(node.id)) {
				seenNode.add(node.id);
				nodes.push(node);
			}
			const seenEdge = new Set(current.edges.map((edge) => {
				const [a, b] = edge.source < edge.target ? [edge.source, edge.target] : [edge.target, edge.source];
				return `${a}|${b}`;
			}));
			const edges = [...current.edges];
			for (const edge of neighbors.edges) {
				const [a, b] = edge.source < edge.target ? [edge.source, edge.target] : [edge.target, edge.source];
				const key = `${a}|${b}`;
				if (!seenEdge.has(key)) {
					seenEdge.add(key);
					edges.push(edge);
				}
			}
			const degree = /* @__PURE__ */ new Map();
			for (const edge of edges) {
				degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
				degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
			}
			return {
				...current,
				nodes: nodes.map((node) => ({
					...node,
					degree: degree.get(node.id) ?? node.degree ?? 1
				})),
				edges,
				node_count: nodes.length,
				edge_count: edges.length
			};
		}
		/**
		* 管理全局采样与点击展开。
		* @param density - 采样边上限
		* @param minWeight - 最小边权
		*/
		function useGraphSample(density, minWeight) {
			const [sample, setSample] = (0, react.useState)(null);
			const [loading, setLoading] = (0, react.useState)(true);
			const [error, setError] = (0, react.useState)(null);
			const [expanding, setExpanding] = (0, react.useState)(null);
			const [reloadToken, setReloadToken] = (0, react.useState)(0);
			const [attempt, setAttempt] = (0, react.useState)(0);
			(0, react.useEffect)(() => {
				let cancelled = false;
				setLoading(true);
				setError(null);
				(async () => {
					try {
						const data = await loadGraphSample(density, 800, minWeight);
						if (cancelled) return;
						setSample(data);
						setReloadToken((token) => token + 1);
						setLoading(false);
					} catch (e) {
						if (cancelled) return;
						setError(reasonOf(e));
						setLoading(false);
					}
				})();
				return () => {
					cancelled = true;
				};
			}, [
				density,
				minWeight,
				attempt
			]);
			return {
				sample,
				loading,
				error,
				expanding,
				reloadToken,
				expand: (0, react.useCallback)(async (id) => {
					setExpanding((current) => current ?? id);
					try {
						const neighbors = await loadGraphNeighbors(id, 1, 40);
						setSample((current) => current === null ? current : mergeGraph(current, neighbors));
					} catch (e) {
						setError(reasonOf(e));
					} finally {
						setExpanding(null);
					}
				}, []),
				setError,
				reload: () => setAttempt((value) => value + 1)
			};
		}
		//#endregion
		//#region src/ui/GraphView.tsx
		/** 神经全景图：全局采样 + 点击下钻的力导向视图。 */
		/**
		* 渲染神经全景视图。
		* @param props - 返回回调
		* @returns 图谱视图元素
		*/
		function GraphView({ onBack }) {
			const [density, setDensity] = (0, react.useState)(1500);
			const [minWeight, setMinWeight] = (0, react.useState)(.2);
			const { sample, loading, error, expanding, reloadToken, expand, setError, reload } = useGraphSample(density, minWeight);
			const [networks, setNetworks] = (0, react.useState)(/* @__PURE__ */ new Set());
			const [types, setTypes] = (0, react.useState)(/* @__PURE__ */ new Set());
			const [hoveredId, setHoveredId] = (0, react.useState)(null);
			const [hoverPoint, setHoverPoint] = (0, react.useState)(null);
			const [selectedId, setSelectedId] = (0, react.useState)(null);
			const [pendingFocus, setPendingFocus] = (0, react.useState)(null);
			const [searchQuery, setSearchQuery] = (0, react.useState)("");
			const [searchResults, setSearchResults] = (0, react.useState)([]);
			const [searching, setSearching] = (0, react.useState)(false);
			const [sideOpen, setSideOpen] = (0, react.useState)(true);
			const [palette] = (0, react.useState)(readGraphPalette);
			const wrapRef = (0, react.useRef)(null);
			const canvasRef = (0, react.useRef)(null);
			const layoutRef = (0, react.useRef)(null);
			const hoveredRef = (0, react.useRef)(null);
			const selectedRef = (0, react.useRef)(null);
			const previousRef = (0, react.useRef)(/* @__PURE__ */ new Map());
			const drawRef = (0, react.useRef)(() => {});
			const { cameraRef, viewRef, userRef, zoomLabel, update, fit, reset, zoomBy, pan, zoomAtPoint } = useGraphCamera((0, react.useCallback)(() => {
				drawRef.current();
			}, []));
			(0, react.useEffect)(() => {
				if (reloadToken === 0) return;
				setNetworks((current) => current.size === 0 ? current : /* @__PURE__ */ new Set());
				setTypes((current) => current.size === 0 ? current : /* @__PURE__ */ new Set());
				setSelectedId(null);
				setHoveredId(null);
				setSearchQuery("");
				setSearchResults([]);
				previousRef.current = /* @__PURE__ */ new Map();
			}, [reloadToken]);
			const visible = (0, react.useMemo)(() => {
				if (sample === null) return {
					nodes: [],
					edges: []
				};
				const typeFilter = types.size > 0 ? types : null;
				const nodes = sample.nodes.filter((node) => typeFilter === null || typeFilter.has(typeBucket(node.type)));
				const allowed = new Set(nodes.map((node) => node.id));
				const networkFilter = networks.size > 0 ? networks : null;
				return {
					nodes,
					edges: sample.edges.filter((edge) => {
						if (!allowed.has(edge.source) || !allowed.has(edge.target)) return false;
						if (networkFilter !== null && !networkFilter.has(edge.network ?? "")) return false;
						return true;
					})
				};
			}, [
				sample,
				networks,
				types
			]);
			const draw = (0, react.useCallback)(() => {
				const canvas = canvasRef.current;
				const layout = layoutRef.current;
				if (canvas === null || layout === null) return;
				drawGraph(canvas, layout, {
					camera: cameraRef.current,
					view: viewRef.current,
					hoveredId: hoveredRef.current,
					selectedId: selectedRef.current,
					palette,
					dpr: window.devicePixelRatio || 1
				});
			}, [
				cameraRef,
				viewRef,
				palette
			]);
			(0, react.useEffect)(() => {
				drawRef.current = draw;
			}, [draw]);
			(0, react.useEffect)(() => {
				const wrap = wrapRef.current;
				const canvas = canvasRef.current;
				if (wrap === null || canvas === null) return;
				const resize = () => {
					const rect = wrap.getBoundingClientRect();
					alignCanvas(canvas, rect.width, rect.height, viewRef);
					if (!userRef.current && layoutRef.current !== null) fit(layoutRef.current.nodes);
					draw();
				};
				resize();
				const observer = new ResizeObserver(resize);
				observer.observe(wrap);
				return () => observer.disconnect();
			}, [
				draw,
				loading,
				userRef,
				viewRef,
				fit
			]);
			(0, react.useEffect)(() => {
				const canvas = canvasRef.current;
				if (canvas === null || visible.nodes.length === 0) {
					layoutRef.current = null;
					return;
				}
				const wrap = wrapRef.current;
				if (wrap !== null) {
					const rect = wrap.getBoundingClientRect();
					if (rect.width > 0 && rect.height > 0) alignCanvas(canvas, rect.width, rect.height, viewRef);
				}
				const first = layoutRef.current === null;
				const layout = new ForceLayout(visible.nodes, visible.edges, previousRef.current);
				layoutRef.current = layout;
				if (first || !userRef.current) fit(layout.nodes);
				const tickPerFrame = visible.nodes.length > 500 ? 1 : 2;
				let ticks = 0;
				let frame = 0;
				const step = () => {
					for (let i = 0; i < tickPerFrame; i += 1) {
						layout.tick();
						ticks += 1;
					}
					if (!userRef.current && (ticks % 15 === 0 || !layout.isCooling())) fit(layout.nodes);
					previousRef.current = layout.positions();
					draw();
					if (layout.isCooling()) frame = requestAnimationFrame(step);
				};
				frame = requestAnimationFrame(step);
				return () => cancelAnimationFrame(frame);
			}, [
				visible,
				draw,
				fit,
				userRef,
				viewRef
			]);
			(0, react.useEffect)(() => {
				hoveredRef.current = hoveredId;
				draw();
			}, [hoveredId, draw]);
			(0, react.useEffect)(() => {
				selectedRef.current = selectedId;
				draw();
			}, [selectedId, draw]);
			(0, react.useEffect)(() => {
				const query = searchQuery.trim();
				if (query === "") {
					setSearchResults([]);
					setSearching(false);
					return;
				}
				setSearching(true);
				const timer = window.setTimeout(() => {
					(async () => {
						try {
							setSearchResults(await searchGraphNodes(query));
						} catch (e) {
							setError(reasonOf(e));
						} finally {
							setSearching(false);
						}
					})();
				}, 250);
				return () => window.clearTimeout(timer);
			}, [searchQuery, setError]);
			const centerOn = (0, react.useCallback)((node) => {
				update({
					x: node.x,
					y: node.y,
					zoom: Math.max(.6, cameraRef.current.zoom)
				}, true);
			}, [cameraRef, update]);
			const focusNode = (id) => {
				setSelectedId(id);
				const node = layoutRef.current?.nodes.find((candidate) => candidate.id === id);
				if (node !== void 0) {
					centerOn(node);
					return;
				}
				setPendingFocus(id);
				expand(id);
			};
			(0, react.useEffect)(() => {
				if (pendingFocus === null) return;
				let attempts = 0;
				let timer = 0;
				const locate = () => {
					const node = layoutRef.current?.nodes.find((candidate) => candidate.id === pendingFocus);
					if (node !== void 0 && attempts >= 3) {
						setPendingFocus(null);
						centerOn(node);
						return;
					}
					attempts += 1;
					if (attempts < 12) timer = window.setTimeout(locate, 150);
					else setPendingFocus(null);
				};
				locate();
				return () => window.clearTimeout(timer);
			}, [pendingFocus, centerOn]);
			const resetView = () => {
				const layout = layoutRef.current;
				if (layout === null) return;
				reset(layout.nodes);
			};
			const hitTestAt = (0, react.useCallback)((x, y) => {
				return hitTest(layoutRef.current ?? new ForceLayout([], []), cameraRef.current, viewRef.current, x, y)?.id ?? null;
			}, [cameraRef, viewRef]);
			const toggleSet = (set, value) => {
				const next = new Set(set);
				if (next.has(value)) next.delete(value);
				else next.add(value);
				return next;
			};
			const sortedNodes = (0, react.useMemo)(() => [...sample?.nodes ?? []].sort((a, b) => b.degree - a.degree).slice(0, 12), [sample]);
			const selectedNode = sample?.nodes.find((node) => node.id === selectedId) ?? null;
			const networkList = sample?.sample.networks ?? [];
			const totals = sample?.totals;
			const stats = totals === void 0 ? "采样中…" : `${totals.edges.toLocaleString()} 边 / ${totals.nodes.toLocaleString()} 节点 · 当前采样 ${visible.edges.length} 边 / ${visible.nodes.length} 节点`;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-graph",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-graph-head",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h2", { children: "神经全景" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("p", {
							className: "bc-graph-stats",
							children: stats
						})] }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-graph-head-actions",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
								label: sideOpen ? "收起详情" : "展开详情",
								icon: PanelIcon,
								active: sideOpen,
								onClick: () => setSideOpen((value) => !value)
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "ghost",
								onClick: onBack,
								children: "返回面板"
							})]
						})]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(GraphToolbar, {
						density,
						onDensity: setDensity,
						minWeight,
						onMinWeight: setMinWeight,
						zoomLabel,
						onZoomIn: () => zoomBy(1.25),
						onZoomOut: () => zoomBy(.8),
						onResetView: resetView,
						searchQuery,
						onSearchQuery: setSearchQuery,
						searchResults,
						searching,
						onPickSearch: (node) => {
							setSearchQuery("");
							setSearchResults([]);
							focusNode(node.id);
						},
						networks: networkList,
						selectedNetworks: networks,
						onToggleNetwork: (network) => setNetworks((current) => toggleSet(current, network)),
						selectedTypes: types,
						onToggleType: (type) => setTypes((current) => toggleSet(current, type))
					}),
					error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-backup-error",
						children: [error, /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
							size: "sm",
							variant: "ghost",
							onClick: reload,
							children: "重试"
						})]
					}),
					loading ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-graph-empty",
						children: "正在采样…"
					}) : visible.nodes.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-graph-empty",
						children: "没有可展示的节点：调低最小权重或清空过滤。"
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-graph-body",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(GraphCanvas, {
							canvasRef,
							wrapRef,
							nodes: visible.nodes.length,
							edges: visible.edges.length,
							zoomLabel,
							selectedId,
							hoveredId,
							hoverPoint,
							expanding,
							hint: "滚轮缩放 · 拖拽平移 · 点击节点展开",
							hitTestAt,
							onPan: (dx, dy) => pan(dx, dy),
							onHover: (id, point) => {
								setHoveredId(id);
								setHoverPoint(point);
							},
							onPick: (id) => {
								setSelectedId(id);
								expand(id);
							},
							onWheel: (point, factor) => zoomAtPoint(point.x, point.y, factor)
						}), sideOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(GraphSidebar, {
							selectedNode,
							onExpandSelected: () => {
								if (selectedNode !== null) expand(selectedNode.id);
							},
							onCenterSelected: () => {
								const node = layoutRef.current?.nodes.find((candidate) => candidate.id === selectedId);
								if (node !== void 0) centerOn(node);
							},
							sortedNodes,
							onSelectNode: (node) => {
								setSelectedId(node.id);
								expand(node.id);
							},
							palette
						})]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/smooth.ts
		/** 统一保留一位小数，减小 path 体积。 */
		function fmt(value) {
			return value.toFixed(1);
		}
		/**
		* 生成平滑折线的 SVG path。
		* @param points - 按 x 升序的采样点（至少 1 个）
		* @returns `M … C …` 形式的 path；点不足时退化成直线段
		*/
		function smoothPath(points) {
			const count = points.length;
			if (count === 0) return "";
			const first = points[0];
			if (count === 1) return `M ${fmt(first.x)} ${fmt(first.y)}`;
			const second = points[1];
			if (count === 2) return `M ${fmt(first.x)} ${fmt(first.y)} L ${fmt(second.x)} ${fmt(second.y)}`;
			const dx = [];
			const slope = [];
			for (let index = 0; index < count - 1; index += 1) {
				const left = points[index];
				const right = points[index + 1];
				const width = right.x - left.x;
				dx.push(width);
				slope.push(width === 0 ? 0 : (right.y - left.y) / width);
			}
			const tangent = new Array(count).fill(0);
			tangent[0] = slope[0] ?? 0;
			tangent[count - 1] = slope[count - 2] ?? 0;
			for (let index = 1; index < count - 1; index += 1) {
				const previous = slope[index - 1] ?? 0;
				const next = slope[index] ?? 0;
				if (previous * next <= 0) {
					tangent[index] = 0;
					continue;
				}
				const w1 = 2 * (dx[index] ?? 0) + (dx[index - 1] ?? 0);
				const w2 = (dx[index] ?? 0) + 2 * (dx[index - 1] ?? 0);
				tangent[index] = (w1 + w2) / (w1 / previous + w2 / next);
			}
			let path = `M ${fmt(first.x)} ${fmt(first.y)}`;
			for (let index = 0; index < count - 1; index += 1) {
				const left = points[index];
				const right = points[index + 1];
				const width = dx[index] ?? 0;
				const c1x = left.x + width / 3;
				const c1y = left.y + (tangent[index] ?? 0) * width / 3;
				const c2x = right.x - width / 3;
				const c2y = right.y - (tangent[index + 1] ?? 0) * width / 3;
				path += ` C ${fmt(c1x)} ${fmt(c1y)}, ${fmt(c2x)} ${fmt(c2y)}, ${fmt(right.x)} ${fmt(right.y)}`;
			}
			return path;
		}
		/**
		* 面积填充路径：平滑曲线 + 回落到基线闭合。
		* @param points - 采样点（按 x 升序）
		* @param baseline - 基线 y（通常图表底部）
		* @returns 闭合的 SVG path
		*/
		function smoothAreaPath(points, baseline) {
			if (points.length === 0) return "";
			const first = points[0];
			const last = points[points.length - 1];
			return `${smoothPath(points)} L ${fmt(last.x)} ${fmt(baseline)} L ${fmt(first.x)} ${fmt(baseline)} Z`;
		}
		//#endregion
		//#region src/ui/Sparkline.tsx
		/**
		* 迷你趋势线：指标卡里那根 20px 高的曲线（单调三次贝塞尔平滑）。
		*
		* 只在至少两个有效采样点时渲染（一个点画不出趋势）；
		* 用 viewBox + width="100%" 自适应卡片宽度。
		*/
		const VIEW_WIDTH = 100;
		/**
		* 渲染一条迷你折线。
		* @param props - 数值序列与尺寸
		* @returns SVG 元素；点数不足时返回 null
		*/
		function Sparkline({ values, height = 20, className }) {
			if (values.length < 2) return null;
			const padding = 2;
			const min = Math.min(...values);
			const span = Math.max(...values) - min || 1;
			const step = VIEW_WIDTH / (values.length - 1);
			const path = smoothPath(values.map((value, index) => ({
				x: index * step,
				y: height - padding - (value - min) / span * (height - padding * 2)
			})));
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("svg", {
				className: className === void 0 ? "bc-spark" : `bc-spark ${className}`,
				viewBox: `0 0 ${VIEW_WIDTH} ${height}`,
				width: "100%",
				height,
				preserveAspectRatio: "none",
				role: "img",
				"aria-label": "趋势",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
					d: path,
					fill: "none",
					stroke: "currentColor",
					strokeWidth: "1.5",
					strokeLinejoin: "round",
					strokeLinecap: "round",
					vectorEffect: "non-scaling-stroke"
				})
			});
		}
		//#endregion
		//#region src/ui/time.ts
		/**
		* 时间戳小工具：管理器返回的时间戳有两种写法（ISO 带 T / 空格分隔），
		* 图表和悬停读数共用这里的解析与短日期格式。
		*/
		/** `2026-11-07T23:18:28` / `2026-11-07 23:18:28` → 毫秒时间戳。 */
		function parseTs(ts) {
			const normalized = ts.includes("T") ? ts : ts.replace(" ", "T");
			return Date.parse(normalized);
		}
		/** `2026-11-07T23:18:28` → `11-07`。 */
		function shortDate(ts) {
			const day = ts.slice(5, 10);
			return day.length === 5 ? day : ts.slice(0, 10);
		}
		//#endregion
		//#region src/ui/StatTiles.tsx
		/**
		* 概览指标带：数据库 / 知识边 / 笔记 / 记忆 / 失败边 / 上次备份。
		*
		* 前五项各带一条 30 天迷你趋势线，点开看完整趋势（可切 7 / 30 / 90 / 365 天窗口）。
		* 「失败边」有值时整块换成警示底色，而不是把数字染成低对比度文字。
		*/
		/** 指标带里趋势线的窗口（天）。 */
		const SPARK_DAYS = 30;
		/** 取最近 N 天里该指标的数值（升序，跳过空点）。 */
		function seriesValues(points, key) {
			if (points === void 0) return [];
			const cutoff = Date.now() - SPARK_DAYS * 864e5;
			const values = [];
			for (const point of points) {
				const value = point[key];
				if (value === null) continue;
				const stamp = parseTs(point.ts);
				if (Number.isFinite(stamp) && stamp >= cutoff) values.push(value);
			}
			return values;
		}
		function Stat({ label, value, hint, tone, spark, compact = false, onClick }) {
			const className = compact ? "bc-kpi bc-kpi-secondary" : "bc-kpi";
			const content = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "bc-kpi-label",
					children: label
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "bc-kpi-value",
					children: value
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
					className: "bc-kpi-hint",
					children: hint
				}),
				!compact && spark !== void 0 && spark.length > 1 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Sparkline, { values: spark })
			] });
			if (onClick === void 0) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className,
				"data-tone": tone,
				children: content
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
				type: "button",
				className: compact ? `${className} bc-kpi-action` : `${className} bc-kpi-action`,
				"data-tone": tone,
				onClick,
				children: content
			});
		}
		/**
		* 渲染概览指标。
		* @param props.overview - `/status` 返回值；为空时不渲染
		* @param props.now - 当前毫秒时间戳，用于相对时间
		* @param props.history - `/status/history` 的采样点；为空时只显示数值
		* @param props.onOpenTrend - 点开某个指标的趋势图
		* @returns 指标网格元素
		*/
		function OverviewTiles({ overview, now, history, onOpenTrend }) {
			const backupAt = overview.last_backup.at;
			const backupSize = overview.last_backup.size_mb;
			const backupHint = [formatShortMoment(backupAt), backupSize === null ? null : formatMegabytes(backupSize)].filter((part) => part !== null).join(" · ");
			const points = history?.points;
			const hasFailures = (overview.failure_edges ?? 0) > 0;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-kpis",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Stat, {
						label: "数据库",
						value: formatMegabytes(overview.db_size_mb),
						hint: "brain.db",
						spark: seriesValues(points, "db_size_mb"),
						onClick: () => onOpenTrend("db_size_mb")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Stat, {
						label: "知识边",
						value: formatCount(overview.edges),
						hint: "图谱连接",
						spark: seriesValues(points, "edges"),
						onClick: () => onOpenTrend("edges")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Stat, {
						label: "笔记",
						value: formatCount(overview.notes),
						hint: "vault 索引",
						spark: seriesValues(points, "notes"),
						onClick: () => onOpenTrend("notes")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Stat, {
						label: "记忆",
						value: formatCount(overview.sessions),
						hint: "会话记忆",
						spark: seriesValues(points, "sessions"),
						onClick: () => onOpenTrend("sessions")
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-kpis-secondary",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Stat, {
							label: "失败边",
							value: formatCount(overview.failure_edges),
							hint: "待消解 · 查看",
							tone: hasFailures ? "warn" : void 0,
							compact: true,
							onClick: () => onOpenTrend("failure_edges")
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Stat, {
							label: "上次备份",
							value: formatRelative(backupAt, now),
							hint: backupHint === "" ? "暂无备份" : backupHint,
							compact: true
						})]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/GroupMenu.tsx
		/** 分组「⋯」菜单：把全部启动/重启/停止收进一个溢出菜单。 */
		/**
		* 渲染分组操作菜单。
		* @param props - 分组计数与动作
		* @returns 菜单入口（无可执行动作时不渲染）
		*/
		function GroupMenu(props) {
			const { group, running, stopped, busy, onStartAll, onRestartAll, onStopAll } = props;
			const [open, setOpen] = (0, react.useState)(false);
			const items = [];
			if (stopped > 0) items.push({
				id: "start",
				label: `全部启动（${stopped} 个）`,
				disabled: busy !== null
			});
			if (running > 0) {
				items.push({
					id: "restart",
					label: `全部重启（${running} 个）`,
					disabled: busy !== null
				});
				items.push({
					id: "stop",
					label: `全部停止（${running} 个）`,
					disabled: busy !== null
				});
			}
			if (items.length === 0) return null;
			const select = (id) => {
				setOpen(false);
				if (id === "start") onStartAll();
				else if (id === "restart") onRestartAll();
				else if (id === "stop") onStopAll();
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Menu, {
				open,
				anchor: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					className: "bc-icon-btn",
					icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconEllipsis, { size: 16 }),
					"aria-label": `${group}分组操作`,
					"aria-haspopup": "menu",
					"aria-expanded": open,
					disabled: busy !== null,
					onClick: () => setOpen((value) => !value)
				}),
				items,
				onSelect: select,
				onClose: () => setOpen(false),
				align: "end",
				side: "bottom",
				portal: true
			});
		}
		//#endregion
		//#region src/ui/UnitMenu.tsx
		/**
		* 单元「更多」菜单：收纳不常点的单元级设置。
		*
		* 菜单项语义：
		*   - 随管理器启动：勾选态 = enabled（管理器下次启动时是否恢复该单元，不改当前进程）
		*   - 接管为子进程：只在该单元是外部进程时出现（会重启它一次，交给管理器托管）
		*/
		/**
		* 渲染单元级「更多」图标按钮与它收纳的菜单。
		* @param props - 单元快照与单元级动作
		* @returns 菜单入口（含锚定菜单）
		*/
		function UnitMenu({ unit, disabled, onDetail, onRestart, onToggleEnabled, onAdopt }) {
			const [open, setOpen] = (0, react.useState)(false);
			const items = [];
			if (unit.running) items.push({
				id: "restart",
				label: "重启（短暂中断）",
				disabled
			});
			items.push({
				id: "detail",
				label: "查看详情"
			});
			items.push({
				id: "enabled",
				label: "随管理器启动",
				disabled
			});
			if (unit.running && unit.child_of_manager === false) items.push({
				id: "adopt",
				label: "接管为子进程（会重启）",
				disabled
			});
			const select = (id) => {
				setOpen(false);
				if (id === "restart") onRestart(unit.name);
				else if (id === "detail") onDetail(unit.name);
				else if (id === "enabled") onToggleEnabled(unit.name, !unit.enabled);
				else if (id === "adopt") onAdopt(unit.name);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Menu, {
				open,
				anchor: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					className: "bc-icon-btn",
					icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconEllipsis, { size: 16 }),
					"aria-label": "单元更多操作",
					"aria-haspopup": "menu",
					"aria-expanded": open,
					disabled,
					onClick: () => setOpen((value) => !value)
				}),
				items,
				selectedId: unit.enabled ? "enabled" : void 0,
				onSelect: select,
				onClose: () => setOpen(false),
				align: "end",
				side: "bottom",
				portal: true
			});
		}
		//#endregion
		//#region src/ui/ServiceCard.tsx
		/**
		* 单个受管单元卡片：状态灯 + 名称 + 端口 + 描述 + 运行信息 + 图标操作。
		*
		* 纯展示组件，不自己发请求；启停与日志由页面统一下发，状态以管理器回报为准。
		*/
		const STATE_DOT = {
			运行中: "done",
			已停止: "idle",
			异常: "error"
		};
		/**
		* 渲染一张单元卡片。
		* @param props - 单元快照与回调
		* @returns 卡片元素
		*/
		function ServiceCard({ unit, now, busyAction, disabled, logOpen, dependents, onLog, onAction, onToggleEnabled, onAdopt, onDetail }) {
			const details = [];
			if (unit.running) {
				if (unit.state === "异常" && unit.health_error) details.push(`健康探测失败：${unit.health_error}`);
				const uptime = formatUptime(unit.started_at, now);
				if (uptime !== null) details.push(`已运行 ${uptime}`);
				if (typeof unit.pid === "number") details.push(`pid ${unit.pid}`);
				if (unit.child_of_manager === false) details.push("外部进程");
			} else {
				details.push(unit.enabled ? "随管理器启动" : "不自动启动");
				if (typeof unit.last_exit_code === "number") details.push(`退出码 ${unit.last_exit_code}`);
			}
			const depends = unit.depends ?? [];
			if (depends.length > 0) details.push(`依赖 ${depends.join("、")}`);
			if (dependents.length > 0) details.push(`被 ${dependents.join("、")} 依赖`);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("article", {
				className: "bc-card",
				"data-abnormal": unit.running && unit.state === "异常" ? "true" : void 0,
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-card-top",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StateDot, { state: STATE_DOT[unit.state] ?? "warning" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "bc-name",
								children: unit.name
							}),
							unit.port !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "bc-port",
								children: [":", unit.port]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "bc-spacer" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-actions",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
										label: logOpen ? "收起日志" : "查看日志",
										icon: IconList,
										disabled,
										active: logOpen,
										onClick: () => onLog(unit.name)
									}),
									unit.running ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(react_jsx_runtime.Fragment, { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
										label: "停止",
										icon: IconStop,
										danger: true,
										disabled,
										busy: busyAction === "stop",
										onClick: () => onAction(unit.name, "stop")
									}) }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
										label: "启动",
										icon: IconPlay,
										disabled,
										busy: busyAction === "start",
										onClick: () => onAction(unit.name, "start")
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(UnitMenu, {
										unit,
										disabled,
										onDetail,
										onRestart: (name) => onAction(name, "restart"),
										onToggleEnabled,
										onAdopt
									})
								]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-desc",
						children: unit.desc
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-meta",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-meta-state",
							"data-abnormal": unit.state === "异常",
							children: unit.state
						}), details.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "bc-meta-detail",
							children: ["· ", details.join(" · ")]
						})]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/UnitSection.tsx
		/**
		* 一个分组：标题行（运行计数 + 全部启动/重启/停止）+ 该组的单元卡片。
		*/
		/**
		* 渲染一个服务分组。
		* @param props - 分组、成员与回调
		* @returns 分组元素
		*/
		function UnitSection({ group, members, now, busy, logName, dependents, onLog, onAction, onStartAll, onStopAll, onRestartAll, onToggleEnabled, onAdopt, onDetail, collapsed, onToggleCollapse }) {
			const running = members.filter((unit) => unit.running).length;
			const stopped = members.length - running;
			const abnormal = members.filter((unit) => unit.state !== "运行中" && unit.state !== "已停止").length;
			const severity = (unit) => {
				if (unit.state !== "运行中" && unit.state !== "已停止") return 0;
				return unit.running ? 1 : 2;
			};
			const ordered = [...members].sort((left, right) => severity(left) - severity(right));
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "bc-section",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-section-head",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
							type: "button",
							className: "bc-section-collapse",
							"aria-label": collapsed ? "展开分组" : "折叠分组",
							"aria-expanded": !collapsed,
							onClick: () => onToggleCollapse(group),
							children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								"data-collapsed": collapsed || void 0,
								children: "▾"
							})
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-section-name",
							children: group
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "bc-section-count",
							children: [
								running,
								" / ",
								members.length,
								" 运行"
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(GroupMenu, {
							group,
							running,
							stopped,
							busy,
							onStartAll: () => onStartAll(group),
							onRestartAll: () => onRestartAll(group),
							onStopAll: () => onStopAll(group)
						}),
						abnormal > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "bc-section-warn",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "bc-status-dot",
									"aria-hidden": "true"
								}),
								abnormal,
								" 个异常"
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "bc-rule" })
					]
				}), !collapsed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-grid",
					children: ordered.map((unit) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ServiceCard, {
						unit,
						now,
						busyAction: busyActionOf(busy, unit.name),
						disabled: busy !== null,
						logOpen: logName === unit.name,
						dependents: dependents[unit.name] ?? [],
						onLog,
						onAction,
						onToggleEnabled,
						onAdopt,
						onDetail
					}, unit.name))
				})]
			});
		}
		//#endregion
		//#region src/ui/GraphIcon.tsx
		/**
		* 图谱入口图标：三个节点两两连线；规格与 SettingsIcon 一致（24 viewBox、stroke 1.7）。
		* @param props - 逻辑尺寸，默认 16
		* @returns 图标元素
		*/
		function GraphIcon({ size = 16 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: "6",
						cy: "6",
						r: "2.4"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: "18",
						cy: "12",
						r: "2.4"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
						cx: "6",
						cy: "18",
						r: "2.4"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M8.1 7.2 15.9 10.8M8.1 16.8 15.9 13.2M6 8.4v7.2" })
				]
			});
		}
		//#endregion
		//#region src/ui/SettingsIcon.tsx
		/**
		* 设置齿轮图标（内联 SVG，跟随当前文字色）。
		* @param props - 逻辑尺寸，默认 16
		* @returns 图标元素
		*/
		function SettingsIcon({ size = 16 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("circle", {
					cx: "12",
					cy: "12",
					r: "3.2"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1.03 1.56V21a2 2 0 1 1-4 0v-.11a1.7 1.7 0 0 0-1.1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1.03H3a2 2 0 1 1 0-4h.11a1.7 1.7 0 0 0 1.55-1.1 1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1.03-1.55V3a2 2 0 1 1 4 0v.11a1.7 1.7 0 0 0 1.03 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.7 1.7 0 0 0-.34 1.87V9c.24.63.84 1.04 1.52 1.04H21a2 2 0 1 1 0 4h-.11a1.7 1.7 0 0 0-1.49 1z" })]
			});
		}
		//#endregion
		//#region src/ui/MoreMenu.tsx
		/**
		* 头部「更多」菜单：把备份、清理备份、清理缓存、开机启动收纳成一个 ⋯ 入口。
		*
		* 菜单语义：立即备份 / 清理备份… / 清理缓存…（各自打开对话框）/ 开机启动（勾选态 = 已开启）。
		* 外部点击、Esc、焦点归还都交给宿主的 Menu 原语，不自己维护浮层。
		*/
		/**
		* 渲染「更多」图标按钮与它收纳的菜单。
		* @param props - 开机启动状态、忙碌标记与各动作
		* @returns 菜单入口（含锚定菜单）
		*/
		function MoreMenu({ autostart, busy, onBackup, onPrune, onCaches, onIndex, onAutoRecover, onCheckup, onStorage, onDependencies, onDiagnostics, onToggleAutostart, onShutdown }) {
			const [open, setOpen] = (0, react.useState)(false);
			const items = [
				{
					id: "backup",
					label: busy === "backup" ? "备份中…" : "立即备份",
					disabled: busy !== null
				},
				{
					id: "prune",
					label: "清理备份…",
					disabled: busy !== null
				},
				{
					id: "caches",
					label: "清理缓存…",
					disabled: busy !== null
				},
				{
					type: "separator",
					id: "index-separator"
				},
				{
					id: "index",
					label: "索引与嵌入状态…",
					disabled: busy !== null
				},
				{
					id: "auto-recover",
					label: "自动恢复记录…",
					disabled: busy !== null
				},
				{
					id: "checkup",
					label: "系统体检…",
					disabled: busy !== null
				},
				{
					id: "storage",
					label: "存储概览…",
					disabled: busy !== null
				},
				{
					id: "dependencies",
					label: "依赖关系…",
					disabled: busy !== null
				},
				{
					id: "diagnostics",
					label: "下载诊断包",
					disabled: busy !== null
				}
			];
			if (autostart !== null && autostart.supported) items.push({
				type: "separator",
				id: "autostart-separator"
			}, {
				id: "autostart",
				label: busy === "autostart" ? "设置中…" : "开机启动",
				disabled: busy !== null
			});
			items.push({
				type: "separator",
				id: "shutdown-separator"
			}, {
				id: "shutdown",
				label: "关闭启动器…",
				disabled: busy !== null
			});
			const select = (id) => {
				setOpen(false);
				if (id === "backup") onBackup();
				else if (id === "prune") onPrune();
				else if (id === "caches") onCaches();
				else if (id === "index") onIndex();
				else if (id === "auto-recover") onAutoRecover();
				else if (id === "checkup") onCheckup();
				else if (id === "storage") onStorage();
				else if (id === "dependencies") onDependencies();
				else if (id === "diagnostics") onDiagnostics();
				else if (id === "autostart") onToggleAutostart();
				else if (id === "shutdown") onShutdown();
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Menu, {
				open,
				anchor: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					className: "bc-icon-btn",
					icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconEllipsis, { size: 16 }),
					"aria-label": "更多操作",
					"aria-haspopup": "menu",
					"aria-expanded": open,
					onClick: () => setOpen((value) => !value)
				}),
				items,
				selectedId: autostart?.enabled === true ? "autostart" : void 0,
				onSelect: select,
				onClose: () => setOpen(false),
				align: "end",
				side: "bottom",
				portal: true
			});
		}
		//#endregion
		//#region src/ui/PanelHeader.tsx
		/** 面板顶部：logo、运行计数、四类告警与操作入口。 */
		/**
		* 渲染面板顶部栏。
		* @param props - 运行状态、告警与操作回调
		* @returns 顶部栏元素
		*/
		function PanelHeader(props) {
			const { unitsCount, runningCount, autostart, abnormalCount, cronAlerts, diskFree, diskPercent, diskThresholds, refreshing, busy, onFocusAbnormal, onOpenIndex, onOpenStorage, onOpenGraph, onOpenSettings, onRefresh, onBackup, onPrune, onCaches, onAutoRecover, onCheckup, onDependencies, onDiagnostics, onToggleAutostart, onShutdown } = props;
			const autostartOn = autostart?.supported === true && autostart.enabled;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
				className: "bc-header",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "bc-logo",
						"aria-hidden": "true",
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(BrainConsoleIcon, {
							size: 18,
							title: "TiSenT Brain"
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h1", {
						className: "bc-title",
						children: "TiSenT Brain"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Tooltip, {
						label: autostartOn ? "开机启动：已开启（⋯ 菜单里可关）" : "开机启动：未开启（⋯ 菜单里可开）",
						side: "bottom",
						delayMs: 150,
						portal: true,
						disabled: autostart === null || !autostart.supported,
						children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "bc-count",
							"data-tone": unitsCount > 0 && runningCount === unitsCount ? "all" : void 0,
							"data-autostart": autostartOn ? "on" : "off",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "bc-count-dot" }), unitsCount === 0 ? "—" : `${runningCount} / ${unitsCount} 运行中`]
						})
					}),
					abnormalCount > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: "bc-header-alert",
						title: "定位到第一个异常单元",
						onClick: onFocusAbnormal,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "bc-status-dot",
								"aria-hidden": "true"
							}),
							abnormalCount,
							" 个异常"
						]
					}),
					((cronAlerts?.stale ?? 0) > 0 || (cronAlerts?.zombies ?? 0) > 0) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: "bc-header-alert",
						title: "查看定时任务状态",
						onClick: onOpenIndex,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-status-dot",
							"aria-hidden": "true"
						}), (cronAlerts?.stale ?? 0) > 0 && (cronAlerts?.zombies ?? 0) > 0 ? `定时任务：${cronAlerts?.stale} 过期 · ${cronAlerts?.zombies} 失效` : (cronAlerts?.stale ?? 0) > 0 ? `${cronAlerts?.stale} 个定时任务过期` : `${cronAlerts?.zombies} 条失效心跳`]
					}),
					diskFree !== null && diskThresholds !== null && diskFree / 1024 ** 3 < diskThresholds.warn_gb && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
						type: "button",
						className: "bc-header-alert",
						"data-tone": diskPercent !== null && diskPercent < diskThresholds.critical_percent ? "bad" : "warn",
						title: "打开存储概览",
						onClick: onOpenStorage,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "bc-status-dot",
								"aria-hidden": "true"
							}),
							"磁盘可用 ",
							(diskFree / 1024 ** 3).toFixed(1),
							" GB",
							diskPercent !== null ? ` · ${diskPercent.toFixed(1)}%` : ""
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-header-actions",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
								label: "图谱",
								icon: GraphIcon,
								onClick: onOpenGraph
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
								label: "设置",
								icon: SettingsIcon,
								onClick: onOpenSettings
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
								label: "刷新",
								icon: IconRefresh,
								busy: refreshing,
								onClick: onRefresh
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(MoreMenu, {
								autostart,
								busy,
								onBackup,
								onPrune,
								onCaches,
								onIndex: onOpenIndex,
								onAutoRecover,
								onCheckup,
								onStorage: onOpenStorage,
								onDependencies,
								onDiagnostics,
								onToggleAutostart,
								onShutdown
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/metrics.ts
		/**
		* 指标定义：指标带和趋势图共用一份（标签、单位、格式化）。
		*/
		/** 指标顺序与指标带一致。 */
		const METRICS = [
			{
				key: "db_size_mb",
				label: "数据库",
				unit: "MB",
				format: (value) => formatMegabytes(value),
				threshold: 800,
				badWhen: "up"
			},
			{
				key: "edges",
				label: "知识边",
				unit: "条",
				format: (value) => formatCount(value)
			},
			{
				key: "notes",
				label: "笔记",
				unit: "篇",
				format: (value) => formatCount(value)
			},
			{
				key: "sessions",
				label: "记忆",
				unit: "条",
				format: (value) => formatCount(value)
			},
			{
				key: "failure_edges",
				label: "失败边",
				unit: "条",
				format: (value) => formatCount(value),
				threshold: 300,
				badWhen: "up"
			}
		];
		/** 按 key 取指标定义。 */
		function metricSpec(key) {
			const found = METRICS.find((spec) => spec.key === key);
			if (found === void 0) throw new Error(`unknown metric: ${key}`);
			return found;
		}
		//#endregion
		//#region src/hooks/useAsyncResource.ts
		/** 异步资源：统一的加载/错误/刷新状态，供列表类对话框复用。 */
		/**
		* 管理一次异步拉取。
		* @param fetcher - 稳定的拉取函数（import 的 api 函数或 useCallback 包装）
		* @returns 数据、错误、加载状态与刷新函数
		*/
		function useAsyncResource(fetcher) {
			const [data, setData] = (0, react.useState)(null);
			const [error, setError] = (0, react.useState)(null);
			const [loading, setLoading] = (0, react.useState)(true);
			const reload = (0, react.useCallback)(async () => {
				setLoading(true);
				try {
					setData(await fetcher());
					setError(null);
				} catch (e) {
					setError(reasonOf(e));
				} finally {
					setLoading(false);
				}
			}, [fetcher]);
			(0, react.useEffect)(() => {
				reload();
			}, [reload]);
			return {
				data,
				error,
				loading,
				reload,
				setData,
				setError
			};
		}
		//#endregion
		//#region src/ui/Dialog.tsx
		/**
		* 渲染一个限高、内容可滚动的对话框。
		* @param props - 与共享 Modal 相同的字段
		* @returns 对话框元素
		*/
		function Dialog({ children, ...rest }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Modal, {
				...rest,
				className: "bc-dialog-capped",
				contentClassName: "bc-dialog-content",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-dialog-scroll",
					children
				})
			});
		}
		//#endregion
		//#region src/ui/BackupDialog.tsx
		/**
		* 备份清理对话框：**先列出、再确认**，不做静默删除。
		*
		* 清理是不可逆操作，所以这里刻意多一步：
		*   1) 打开即拉 `/actions/backups`，把每个快照标成「保留 / 将删除」；
		*   2) 保留数可调，但下限是 1 —— 永远留一个回滚点；
		*   3) 只有点确认才调用 `/actions/prune-backups`，删完重新列一遍并显示释放了多少。
		*
		* 删除永远由管理器执行（它才是唯一执行器），本组件只下发 keep 值。
		*/
		/** 默认保留数，与管理器 `prune_backups` 的默认值一致。 */
		const DEFAULT_KEEP = 2;
		/**
		* 渲染备份清理对话框。
		* @param props - 读写回调与关闭命令
		* @returns 对话框元素（挂载即打开，由父组件条件渲染）
		*/
		function BackupDialog({ load, prune, restore, onChanged, onClose }) {
			const { data: listing, error, setError, reload } = useAsyncResource(load);
			const [keep, setKeep] = (0, react.useState)(DEFAULT_KEEP);
			const [busy, setBusy] = (0, react.useState)(false);
			const [result, setResult] = (0, react.useState)(null);
			const [armed, setArmed] = (0, react.useState)(null);
			const [restoring, setRestoring] = (0, react.useState)(null);
			const [restoreNote, setRestoreNote] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				if (listing === null) return;
				setKeep((current) => Math.min(Math.max(1, current), Math.max(1, listing.files.length)));
			}, [listing]);
			const files = listing?.files ?? [];
			const totalMb = listing?.total_mb ?? 0;
			const doomed = files.slice(keep);
			const keptMb = files.slice(0, keep).reduce((sum, file) => sum + file.size_mb, 0);
			const doomedMb = files.slice(keep).reduce((sum, file) => sum + file.size_mb, 0);
			const canPrune = !busy && doomed.length > 0;
			const confirm = async () => {
				setBusy(true);
				setError(null);
				setResult(null);
				try {
					const answer = await prune(keep);
					if (!answer.ok) {
						setError(answer.error ?? "清理失败");
						return;
					}
					setResult(answer);
					onChanged();
					await reload();
				} catch (e) {
					setError(reasonOf(e));
				} finally {
					setBusy(false);
				}
			};
			const runRestore = async (name) => {
				setRestoring(name);
				setError(null);
				setRestoreNote(null);
				try {
					const answer = await restore(name);
					if (!answer.ok) {
						setError(answer.error ?? "恢复失败");
						return;
					}
					const failed = answer.failed ?? [];
					setRestoreNote(`已用 ${answer.restored} 恢复；当前库已备份为 ${answer.safety}` + (failed.length > 0 ? `；未能重启：${failed.join("、")}` : ""));
					onChanged();
					await reload();
				} catch (e) {
					setError(reasonOf(e));
				} finally {
					setRestoring(null);
					setArmed(null);
				}
			};
			const footer = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
				size: "sm",
				variant: "ghost",
				disabled: busy,
				onClick: onClose,
				children: "取消"
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
				size: "sm",
				variant: "primary",
				disabled: !canPrune,
				onClick: () => void confirm(),
				children: busy ? "清理中…" : doomed.length === 0 ? "没有可删的" : `删除 ${doomed.length} 个 · 释放 ${formatMegabytes(doomedMb)}`
			})] });
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Dialog, {
				open: true,
				onClose: busy ? () => {} : onClose,
				title: "清理备份",
				closeLabel: "关闭",
				description: listing === null ? "读取快照列表…" : `${files.length} 个快照 · 共 ${formatMegabytes(totalMb)} · 保留 ${keep} 个后剩 ${formatMegabytes(keptMb)}`,
				footer,
				children: [
					error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-error",
						children: error
					}),
					listing === null && error === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "读取中…"
					}),
					listing !== null && files.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "还没有快照——点标题行的「立即备份」生成第一个。"
					}),
					files.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-backup-keep",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "保留最近" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-stepper",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "bc-stepper-btn",
										"aria-label": "少保留一个",
										disabled: busy || keep <= 1,
										onClick: () => setKeep((current) => Math.max(1, current - 1)),
										children: "−"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-stepper-value",
										"aria-live": "polite",
										children: keep
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "bc-stepper-btn",
										"aria-label": "多保留一个",
										disabled: busy || keep >= files.length,
										onClick: () => setKeep((current) => Math.min(files.length, current + 1)),
										children: "+"
									})
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "个（至少 1 个，保住回滚点）" })
						]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						className: "bc-backup-list",
						children: files.map((file, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
							className: "bc-backup-row",
							"data-doomed": index >= keep || void 0,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "bc-backup-main",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-backup-name",
										title: file.name,
										children: file.name
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-backup-tag",
										children: index < keep ? "保留" : "将删除"
									})]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "bc-backup-sub",
									children: [
										file.at,
										" · ",
										formatMegabytes(file.size_mb)
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "bc-backup-actions",
									children: armed === file.name ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "bc-backup-restore bc-backup-restore-danger",
										disabled: restoring !== null || busy,
										onClick: () => void runRestore(file.name),
										children: restoring === file.name ? "恢复中…" : "确认覆盖（先备份当前库）"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "bc-backup-cancel",
										disabled: restoring !== null,
										onClick: () => setArmed(null),
										children: "取消"
									})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "bc-backup-restore",
										disabled: restoring !== null || busy,
										title: "停止所有服务，用此快照覆盖 brain.db（当前库会先另存）",
										onClick: () => setArmed(file.name),
										children: "恢复…"
									})
								})
							]
						}, file.name))
					})] }),
					restoreNote !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-done",
						role: "status",
						children: restoreNote
					}),
					result !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-done",
						role: "status",
						children: result.removed.length === 0 ? "没有删除任何文件（已经只剩保留数）" : `已删除 ${result.removed.length} 个快照，释放 ${formatMegabytes(result.freed_mb)}`
					})
				]
			});
		}
		//#endregion
		//#region src/ui/CacheDialog.tsx
		/**
		* 缓存清理对话框：只清**大脑自己的**缓存，先列出、再勾选、最后确认。
		*
		* 范围边界：Python 字节码 / ruff / 临时文件 / 图谱与联网缓存。
		* 外部工具的缓存（HF 下载、Codex 运行时、DSH 临时目录）归各自工具所有，这里不碰。
		*
		* 三条安全规则：
		*   1) 受保护条目（图像向量库等）展示但不可选——让人看到「为什么不能删」；
		*   2) 「需确认」条目默认不勾（可疑孤儿、大件）；
		*   3) 只有点确认才下发，删完重新统计并显示释放多少。
		*/
		/** 风险标签的文案。 */
		const RISK_LABEL = {
			safe: "可删",
			confirm: "需确认",
			protected: "受保护"
		};
		/**
		* 渲染缓存清理对话框。
		* @param props - 读写回调与关闭命令
		* @returns 对话框元素（挂载即打开）
		*/
		function CacheDialog({ load, prune, onClose }) {
			const { data: listing, error, setError, reload } = useAsyncResource(load);
			const [selected, setSelected] = (0, react.useState)({});
			const [busy, setBusy] = (0, react.useState)(false);
			const [result, setResult] = (0, react.useState)(null);
			(0, react.useEffect)(() => {
				if (listing === null) return;
				const defaults = {};
				for (const item of listing.items) if (item.default_on && !item.protected && item.available) defaults[item.id] = true;
				setSelected(defaults);
			}, [listing]);
			const items = listing?.items ?? [];
			const selectable = items.filter((item) => !item.protected && item.available);
			const protectedItems = items.filter((item) => item.protected);
			const chosen = selectable.filter((item) => selected[item.id] === true);
			const chosenMb = chosen.reduce((sum, item) => sum + item.size_mb, 0);
			const canPrune = !busy && chosen.length > 0;
			const toggle = (id) => {
				setSelected((current) => ({
					...current,
					[id]: current[id] !== true
				}));
			};
			const confirm = async () => {
				setBusy(true);
				setError(null);
				setResult(null);
				try {
					const answer = await prune(chosen.map((item) => item.id));
					if (!answer.ok) {
						setError(answer.error ?? "清理失败");
						return;
					}
					setResult(answer);
					await reload();
				} catch (e) {
					setError(reasonOf(e));
				} finally {
					setBusy(false);
				}
			};
			const failed = result === null ? [] : result.items.flatMap((entry) => entry.failed.map((reason) => `${entry.label}：${reason}`));
			const notice = error ?? listing?.error ?? null;
			const footer = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
				size: "sm",
				variant: "ghost",
				disabled: busy,
				onClick: onClose,
				children: "取消"
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
				size: "sm",
				variant: "primary",
				disabled: !canPrune,
				onClick: () => void confirm(),
				children: busy ? "清理中…" : chosen.length === 0 ? "未选择" : `清理 ${chosen.length} 项 · 释放 ${formatMegabytes(chosenMb)}`
			})] });
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Dialog, {
				open: true,
				onClose: busy ? () => {} : onClose,
				title: "清理缓存",
				closeLabel: "关闭",
				description: listing === null ? "统计中…" : `大脑自己的缓存 · 共 ${formatMegabytes(listing.total_mb)}，其中可清 ${formatMegabytes(listing.reclaimable_mb)}`,
				footer,
				children: [
					notice !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-error",
						children: notice
					}),
					listing === null && error === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "统计中…"
					}),
					selectable.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						className: "bc-cache-list",
						children: selectable.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
							className: "bc-cache-row",
							"data-risk": item.risk,
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("label", {
								className: "bc-cache-main",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										type: "checkbox",
										className: "bc-cache-check",
										checked: selected[item.id] === true,
										disabled: busy,
										onChange: () => toggle(item.id)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-cache-label",
										children: item.label
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-cache-size",
										children: formatMegabytes(item.size_mb)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-cache-tag",
										children: RISK_LABEL[item.risk]
									})
								]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-cache-note",
								children: item.note
							})]
						}, item.id))
					}),
					selectable.length === 0 && listing !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "没有可清理的缓存"
					}),
					protectedItems.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-cache-section",
						children: "受保护（不是缓存或在用，不可清理）"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						className: "bc-cache-list",
						children: protectedItems.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
							className: "bc-cache-row",
							"data-risk": "protected",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-cache-main",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-cache-lock",
										"aria-hidden": "true",
										children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconShield, { size: 14 })
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-cache-label",
										children: item.label
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-cache-size",
										children: formatMegabytes(item.size_mb)
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-cache-tag",
										children: RISK_LABEL.protected
									})
								]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-cache-note",
								children: item.note
							})]
						}, item.id))
					})] }),
					listing !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-cache-dir",
						children: ["统一位置：", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: listing.cache_dir })]
					}),
					result !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-backup-done",
						role: "status",
						children: [result.items.length === 0 ? "没有清理任何条目" : `已清理 ${result.items.length} 项，释放 ${formatMegabytes(result.freed_mb)}`, failed.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "bc-cache-failed",
							children: [
								"（",
								failed.length,
								" 项失败：",
								failed.slice(0, 2).join("；"),
								"）"
							]
						})]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/FailedEdgesDialog.tsx
		/**
		* 失败边明细：指标带里「失败边」数字点开后的只读清单。
		*
		* 数据来自管理器 `/quality/failed-edges`（读 brain.db 的 neural_edges.failure_count）。
		* 只读——降权/清理策略由 edge_reinforcer 与指标快照的阈值机制负责，面板不在这里改库。
		*/
		/** 把 `note:目录/文件.md` 压成文件名，长路径靠 title 查看。 */
		function shortName(id) {
			const withoutScheme = id.startsWith("note:") ? id.slice(5) : id;
			const parts = withoutScheme.split("/");
			return parts[parts.length - 1] ?? withoutScheme;
		}
		/**
		* 渲染失败边明细。
		* @param props - 读取回调与关闭命令
		* @returns 对话框元素（挂载即打开并读取）
		*/
		function FailedEdgesDialog({ load, onClose }) {
			const { data: listing, error, setError, reload } = useAsyncResource(load);
			const [copied, setCopied] = (0, react.useState)(false);
			const [ignoring, setIgnoring] = (0, react.useState)(null);
			const ignoreOne = async (source, target) => {
				setIgnoring(`${source}\n${target}`);
				try {
					await ignoreFailedEdge(source, target);
					await reload();
				} catch (e) {
					setError(reasonOf(e));
				} finally {
					setIgnoring(null);
				}
			};
			const copyList = async () => {
				if (listing === null || listing.edges.length === 0) return;
				const header = "source	target	failures	weight	confidence	origin	last_seen";
				const rows = listing.edges.map((edge) => [
					edge.source,
					edge.target,
					String(edge.failures),
					String(edge.weight),
					String(edge.confidence),
					edge.origin ?? "",
					edge.last_seen ?? ""
				].join("	"));
				try {
					await navigator.clipboard.writeText([header, ...rows].join("\n"));
					setCopied(true);
					window.setTimeout(() => setCopied(false), 1500);
				} catch {}
			};
			const footer = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [listing !== null && listing.edges.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
				size: "sm",
				variant: "ghost",
				onClick: () => void copyList(),
				children: copied ? "已复制" : `复制清单（${listing.edges.length} 条）`
			}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
				size: "sm",
				variant: "ghost",
				onClick: onClose,
				children: "关闭"
			})] });
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Dialog, {
				open: true,
				onClose,
				title: "失败边",
				closeLabel: "关闭",
				description: listing === null ? "读取中…" : `failure_count > 0 的边 · 实时 ${listing.total ?? "—"} 条`,
				footer,
				children: [
					error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-error",
						children: error
					}),
					listing === null && error === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "读取中…"
					}),
					listing !== null && listing.edges.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "没有失败边"
					}),
					listing !== null && listing.edges.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
						className: "bc-failed-list",
						children: listing.edges.map((edge) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
							className: "bc-failed-row",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-failed-main",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "bc-failed-name",
										title: `${edge.source}\n→ ${edge.target}`,
										children: [
											shortName(edge.source),
											" → ",
											shortName(edge.target)
										]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "bc-failed-count",
										children: ["失败 ", edge.failures]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
										type: "button",
										className: "bc-failed-ignore",
										disabled: ignoring !== null,
										title: "加入忽略名单：不删除边，只从待消解清单隐藏",
										onClick: () => void ignoreOne(edge.source, edge.target),
										children: ignoring === `${edge.source}\n${edge.target}` ? "处理中…" : "忽略"
									})
								]
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-failed-sub",
								children: [
									edge.origin ?? "未知来源",
									" · 权重 ",
									edge.weight.toFixed(3),
									" · ",
									"置信 ",
									edge.confidence.toFixed(2),
									" · ",
									edge.last_seen ?? "—"
								]
							})]
						}, `${edge.source}→${edge.target}`))
					}),
					listing !== null && listing.total !== null && listing.edges.length < listing.total && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-failed-more",
						children: [
							"只显示前 ",
							listing.edges.length,
							" 条，共 ",
							listing.total,
							" 条"
						]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/index/constants.ts
		/** 索引对话框的标签常量与数字格式化。 */
		/** 四个标签页的稳定键。 */
		const TAB_KEYS = [
			"overview",
			"chunks",
			"crons",
			"embed"
		];
		/** 标签文案。 */
		const TAB_LABELS = {
			overview: "概览",
			chunks: "分块",
			crons: "定时任务",
			embed: "手动补嵌"
		};
		/** localStorage 里记住上次标签的键。 */
		const TAB_STORAGE_KEY = "brain.index.tab.v1";
		/** 读取上次停留的标签；没有记录或读取失败时回到概览。 */
		function readStoredTab() {
			try {
				const raw = window.localStorage.getItem(TAB_STORAGE_KEY);
				if (raw !== null && TAB_KEYS.includes(raw)) return raw;
			} catch {}
			return "overview";
		}
		/** 记住上次停留的标签。 */
		function storeTab(tab) {
			try {
				window.localStorage.setItem(TAB_STORAGE_KEY, tab);
			} catch {}
		}
		/** 把可能为空的数值格式化成「—」。 */
		function num(value, suffix = "") {
			return value === null || value === void 0 ? "—" : `${value}${suffix}`;
		}
		//#endregion
		//#region src/ui/index/ChunksPanel.tsx
		/** 分块页：分块索引覆盖。 */
		/**
		* 渲染分块索引页。
		* @param props - 索引健康数据
		* @returns 分块面板
		*/
		function IndexChunksPanel({ health }) {
			const stale = health.chunks.stale_days;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-tab-panel",
				role: "tabpanel",
				"aria-label": "分块",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: "bc-tab-section",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("h4", { children: ["分块索引 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-index-note",
							children: "chunk_index"
						})] }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-index-row",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "已分块笔记 / 总笔记" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
								num(health.chunks.notes),
								" / ",
								num(health.notes)
							] })]
						}),
						(health.chunks.empty ?? 0) > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-index-row",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "空笔记（0 字节，不需分块）" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [num(health.chunks.empty), " 篇"] })]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-index-row",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "缺少分块" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", {
								className: health.chunks.missing ? "bc-index-warn" : "",
								children: [
									num(health.chunks.missing),
									" 篇",
									(health.chunks.missing_sample ?? []).length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "bc-index-sample",
										title: (health.chunks.missing_sample ?? []).join("\n"),
										children: [
											"（如 ",
											(health.chunks.missing_sample ?? [])[0],
											"）"
										]
									})
								]
							})]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-index-row",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "分块总数" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: num(health.chunks.rows) })]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-index-row",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "最后索引" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [health.chunks.last_indexed_at ?? "—", stale !== null && stale !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "bc-index-sample",
								children: [
									" · 最后内容变化 ",
									stale,
									" 天前"
								]
							})] })]
						})
					]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-tab-hint",
					children: "补分块缺失、增量/强制重建在「手动补嵌」页。"
				})]
			});
		}
		//#endregion
		//#region src/ui/index/CronPanel.tsx
		/** 定时任务页：心跳、过期/失效告警与过滤。 */
		/**
		* 渲染定时任务页。
		* @param props - 健康数据、忙碌状态与清理回调
		* @returns 定时任务面板
		*/
		function IndexCronPanel({ health, busy, onPrune }) {
			const [armedPrune, setArmedPrune] = (0, react.useState)(false);
			const [cronQuery, setCronQuery] = (0, react.useState)("");
			const [cronBucket, setCronBucket] = (0, react.useState)("all");
			const allCrons = health.crons_all ?? [];
			const zombieNames = new Set((health.zombie_crons ?? []).map((cron) => cron.name));
			const staleNames = new Set((health.stale_crons ?? []).map((cron) => cron.name));
			const cronFilterActive = cronQuery.trim() !== "" || cronBucket !== "all";
			const filteredCrons = allCrons.filter((cron) => cronQuery.trim() === "" || cron.name.includes(cronQuery.trim())).filter((cron) => {
				if (cronBucket === "all") return true;
				if (cronBucket === "zombie") return zombieNames.has(cron.name);
				if (cronBucket === "stale") return staleNames.has(cron.name);
				return cron.status === "ok";
			}).sort((left, right) => (right.age_hours ?? Number.POSITIVE_INFINITY) - (left.age_hours ?? Number.POSITIVE_INFINITY));
			const prune = async () => {
				await onPrune();
				setArmedPrune(false);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "bc-tab-panel",
				role: "tabpanel",
				"aria-label": "定时任务",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: "bc-tab-section",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("h4", { children: ["管道心跳 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-index-note",
							children: "cron 是否按时跑"
						})] }),
						(health.crons ?? []).length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-index-row",
							children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "暂无心跳数据" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: "—" })]
						}),
						((health.stale_crons ?? []).length > 0 || (health.zombie_crons ?? []).length > 0) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-cron-alert",
							children: [
								(health.stale_crons ?? []).length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "bc-cron-alert-text bc-index-warn",
									children: [
										health.stale_crons?.length,
										" 个定时任务超过",
										" ",
										health.cron_thresholds?.stale_factor ?? 1.5,
										" 倍周期或",
										" ",
										health.cron_thresholds?.stale_hours ?? 72,
										" 小时未运行"
									]
								}),
								(health.zombie_crons ?? []).length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "bc-cron-alert-text",
									children: [health.zombie_crons?.length, " 条失效心跳（代码里已无此任务）"]
								}),
								(health.zombie_crons ?? []).length > 0 && (armedPrune ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "bc-cron-alert-actions",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Button, {
										size: "sm",
										variant: "ghost",
										disabled: busy,
										onClick: () => void prune(),
										children: [
											"确认清理 ",
											health.zombie_crons?.length,
											" 条"
										]
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
										size: "sm",
										variant: "ghost",
										disabled: busy,
										onClick: () => setArmedPrune(false),
										children: "取消"
									})]
								}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									disabled: busy,
									onClick: () => setArmedPrune(true),
									children: "清理失效心跳…"
								}))
							]
						}),
						(health.crons ?? []).map((cron) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-cron-row",
							"data-status": cron.status,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "bc-cron-dot",
									"aria-hidden": "true"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "bc-cron-name",
									children: cron.name
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "bc-cron-age",
									children: cron.age_hours === null ? "从未运行" : `${cron.age_hours} 小时前`
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "bc-cron-interval",
									children: [
										"每 ",
										cron.interval_h,
										" 小时"
									]
								})
							]
						}, cron.name)),
						allCrons.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
							className: "bc-cron-all",
							open: cronFilterActive || void 0,
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("summary", { children: [
									"全部定时任务（",
									allCrons.length,
									"）",
									cronFilterActive && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "bc-cron-filter-count",
										children: [" · 筛选 ", filteredCrons.length]
									})
								] }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "bc-cron-filter",
									children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
										className: "bc-cron-filter-input",
										value: cronQuery,
										placeholder: "筛选任务名",
										onChange: (event) => setCronQuery(event.target.value)
									}), [
										["all", "全部"],
										["ok", "正常"],
										["stale", "过期"],
										["zombie", "失效"]
									].map(([bucket, label]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
										size: "sm",
										variant: cronBucket === bucket ? "outline" : "ghost",
										onClick: () => setCronBucket(bucket),
										children: label
									}, bucket))]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "bc-cron-all-list",
									children: [filteredCrons.map((cron) => {
										const zombie = zombieNames.has(cron.name);
										return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: "bc-cron-row",
											"data-status": cron.status,
											"data-zombie": zombie ? "true" : void 0,
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "bc-cron-dot",
													"aria-hidden": "true"
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
													className: "bc-cron-name",
													children: [cron.name, zombie && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
														className: "bc-cron-flag",
														children: "已失效"
													})]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "bc-cron-age",
													children: cron.age_hours === null ? "从未运行" : `${cron.age_hours} 小时前`
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "bc-cron-interval",
													children: cron.last_run_at ?? "—"
												})
											]
										}, `all-${cron.name}`);
									}), filteredCrons.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "bc-index-row",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "没有匹配的任务" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: "0" })]
									})]
								})
							]
						})
					]
				})
			});
		}
		//#endregion
		//#region src/ui/index/Coverage.tsx
		/**
		* 渲染覆盖率进度条。
		* @param props - 百分比
		* @returns 进度条元素
		*/
		function Coverage({ percent }) {
			const width = percent === null ? 0 : Math.max(0, Math.min(100, percent));
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "bc-coverage",
				role: "img",
				"aria-label": `覆盖 ${percent === null ? "未知" : width.toFixed(1) + "%"}`,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-coverage-fill",
					style: { width: `${width}%` }
				})
			});
		}
		//#endregion
		//#region src/ui/index/EmbedPanel.tsx
		/** 手动补嵌页：动作按钮与任务进度。 */
		/** 运行中的任务：进度条 + 计数 + 当前笔记 + 取消。 */
		function JobProgress({ job, onCancel }) {
			const percent = job.total > 0 ? Math.min(100, job.done / job.total * 100) : 0;
			const summary = job.state === "running" ? `${job.done} / ${job.total} 篇 · 失败 ${job.failed} · 已用 ${job.elapsed_s ?? 0}s${job.eta_s === null ? "" : ` · 预计剩余 ${job.eta_s}s`}` : job.state === "done" ? `完成：${job.done} / ${job.total} 篇，失败 ${job.failed}` : job.state === "cancelled" ? `已取消：处理到 ${job.done} / ${job.total} 篇` : `出错：${job.error ?? "未知原因"}`;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-embed-job",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-embed-job-head",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: job.label ?? job.mode }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: summary }),
							job.state === "running" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "ghost",
								onClick: onCancel,
								children: "取消"
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Coverage, { percent }),
					job.current !== null && job.state === "running" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-embed-current",
						title: job.current,
						children: ["当前：", job.current]
					}),
					job.failures.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
						className: "bc-embed-failures",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("summary", { children: [
							"失败 ",
							job.failed,
							" 篇（点开看前 ",
							job.failures.length,
							" 条）"
						] }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", { children: job.failures.map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: item.path }),
							" — ",
							item.reason
						] }, item.path)) })]
					})
				]
			});
		}
		/**
		* 渲染手动补嵌页。
		* @param props - 健康数据、任务状态与动作
		* @returns 补嵌面板
		*/
		function IndexEmbedPanel({ health, job, busy, running, onRun, onCancel }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "bc-tab-panel",
				role: "tabpanel",
				"aria-label": "手动补嵌",
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: "bc-tab-section",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: "手动补嵌" }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-embed-actions",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Button, {
									size: "sm",
									variant: "ghost",
									disabled: busy || running || (health.vec.missing ?? 0) === 0,
									onClick: () => onRun("vec:fill"),
									children: [
										"补向量缺失（",
										num(health.vec.missing),
										" 篇）"
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Button, {
									size: "sm",
									variant: "ghost",
									disabled: busy || running,
									onClick: () => onRun("vec:rebuild"),
									children: [
										"全量重建向量（",
										num(health.notes),
										" 篇）"
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Button, {
									size: "sm",
									variant: "ghost",
									disabled: busy || running,
									onClick: () => onRun("chunk:rebuild"),
									children: [
										"分块增量重建（",
										num(health.notes),
										" 篇）"
									]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									disabled: busy || running,
									title: "忽略内容哈希，逐篇重建全部分块（会重写数万分块行）；数十秒到数分钟，期间可取消",
									onClick: () => onRun("chunk:force"),
									children: "分块全量重建（强制）"
								}),
								(health.chunks.missing ?? 0) > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Button, {
									size: "sm",
									variant: "ghost",
									disabled: busy || running,
									onClick: () => onRun("chunk:fill"),
									children: [
										"补分块缺失（",
										num(health.chunks.missing),
										" 篇）"
									]
								})
							]
						}),
						job !== null && job.state !== "idle" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(JobProgress, {
							job,
							onCancel
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "bc-tab-hint",
							children: "任务在管理器后台跑，关掉面板也会继续；进度每秒刷新。"
						})
					]
				})
			});
		}
		//#endregion
		//#region src/ui/index/OverviewPanel.tsx
		/** 概览页：向量覆盖、领域覆盖、重试队列。 */
		/**
		* 渲染索引概览页。
		* @param props - 索引健康数据
		* @returns 概览面板
		*/
		function IndexOverviewPanel({ health }) {
			const percent = health.notes !== null && health.notes > 0 && health.vec.total !== null ? Math.min(100, health.vec.total / health.notes * 100) : null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-tab-panel",
				role: "tabpanel",
				"aria-label": "概览",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: "bc-tab-section",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("h4", { children: ["笔记向量 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "bc-index-note",
								children: "vec_cache"
							})] }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-index-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "已向量 / 总笔记" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [
									num(health.vec.total),
									" / ",
									num(health.notes)
								] })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Coverage, { percent }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-index-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "缺少向量" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", {
									className: health.vec.missing ? "bc-index-warn" : "",
									children: [
										num(health.vec.missing),
										" 篇",
										(health.vec.missing_sample ?? []).length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: "bc-index-sample",
											title: (health.vec.missing_sample ?? []).join("\n"),
											children: [
												"（如 ",
												health.vec.missing_sample[0],
												"）"
											]
										})
									]
								})]
							}),
							(health.vec.empty ?? 0) > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-index-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "空笔记（0 字节，不需向量）" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [num(health.vec.empty), " 篇"] })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-index-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "最近 24h 更新" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [num(health.vec.fresh_24h), " 篇"] })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-index-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "最后写入" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: health.vec.last_indexed_at ?? "—" })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-index-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "孤儿向量（笔记已删）" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: num(health.vec.orphans) })]
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: "bc-tab-section",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("h4", { children: ["按领域覆盖 ", /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
								className: "bc-index-note",
								children: "向量 / 笔记"
							})] }),
							(health.by_domain ?? []).length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-index-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "暂无领域数据" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: "—" })]
							}),
							(health.by_domain ?? []).map((bucket) => {
								const bucketPercent = bucket.total > 0 ? bucket.covered / bucket.total * 100 : 0;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "bc-index-domain-row",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: "bc-index-domain-name",
											title: bucket.name,
											children: bucket.name
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: "bc-index-domain-bar",
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", { style: { width: `${bucketPercent}%` } })
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: bucket.missing > 0 ? "bc-index-warn" : "",
											children: [
												bucket.covered,
												" / ",
												bucket.total
											]
										})
									]
								}, bucket.name);
							})
						]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
						className: "bc-tab-section",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: "重试队列" }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-index-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "embed_pending" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", { children: [num(health.pending), " 篇"] })]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-index-row",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "库大小" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: num(health.db_size_mb, " MB") })]
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/index/useIndexHealth.ts
		/** 索引健康数据：拉取、任务轮询、补嵌/清理动作。 */
		/**
		* 管理索引健康数据与后台任务进度。
		* @returns 状态与动作
		*/
		function useIndexHealth() {
			const [health, setHealth] = (0, react.useState)(null);
			const [job, setJob] = (0, react.useState)(null);
			const [error, setError] = (0, react.useState)(null);
			const [busy, setBusy] = (0, react.useState)(false);
			const timer = (0, react.useRef)(null);
			const load = (0, react.useCallback)(async () => {
				try {
					setHealth(await loadIndexHealth());
					setError(null);
				} catch (e) {
					setError(reasonOf(e));
				}
			}, []);
			const poll = (0, react.useCallback)(() => {
				if (timer.current !== null) return;
				timer.current = window.setInterval(() => {
					(async () => {
						try {
							const status = await loadEmbedStatus();
							setJob(status);
							if (status.state !== "running") {
								if (timer.current !== null) {
									window.clearInterval(timer.current);
									timer.current = null;
								}
								await load();
							}
						} catch (e) {
							setError(reasonOf(e));
						}
					})();
				}, 1e3);
			}, [load]);
			(0, react.useEffect)(() => {
				(async () => {
					await load();
					try {
						const status = await loadEmbedStatus();
						setJob(status);
						if (status.state === "running") poll();
					} catch {}
				})();
				return () => {
					if (timer.current !== null) window.clearInterval(timer.current);
				};
			}, [load, poll]);
			return {
				health,
				job,
				error,
				busy,
				load,
				run: (0, react.useCallback)(async (mode) => {
					setBusy(true);
					try {
						const result = await startEmbed(mode);
						if (result.status) setJob(result.status);
						if (result.ok) poll();
						else setError(result.error ?? "任务未启动");
					} catch (e) {
						setError(reasonOf(e));
					} finally {
						setBusy(false);
					}
				}, [poll]),
				pruneZombies: (0, react.useCallback)(async () => {
					setBusy(true);
					try {
						await pruneZombieHeartbeats();
						await load();
					} catch (e) {
						setError(reasonOf(e));
					} finally {
						setBusy(false);
					}
				}, [load]),
				cancel: (0, react.useCallback)(async () => {
					try {
						await cancelEmbed();
					} catch (e) {
						setError(reasonOf(e));
					}
				}, [])
			};
		}
		//#endregion
		//#region src/ui/IndexHealthDialog.tsx
		/**
		* 索引与嵌入状态：回答「知识真的进脑子了吗」，并提供补嵌 / 重建入口。
		*
		* 内容按关注点拆成四个标签页：概览（向量 + 领域 + 重试队列）、分块、定时任务
		* （心跳与失效心跳清理）、手动补嵌（动作与任务进度）。只读部分展示三条链路
		* 的最新覆盖；动作部分触发管理器里的后台任务，运行期间每秒轮询一次进度
		* （完成数 / 总数 / 当前笔记 / 失败 / ETA）。上次停留的标签会被记住。
		*/
		/**
		* 渲染索引与嵌入状态对话框。
		* @param props - 关闭回调
		* @returns 对话框元素（挂载即拉一次状态，运行中每秒刷新）
		*/
		function IndexHealthDialog({ onClose }) {
			const { health, job, error, busy, load, run, pruneZombies, cancel } = useIndexHealth();
			const [tab, setTab] = (0, react.useState)(() => readStoredTab());
			(0, react.useEffect)(() => {
				storeTab(tab);
			}, [tab]);
			const running = job?.state === "running";
			const cronAlerts = (health?.stale_crons ?? []).length + (health?.zombie_crons ?? []).length;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Dialog, {
				open: true,
				onClose,
				title: "索引与嵌入",
				closeLabel: "关闭",
				description: "只读状态 + 手动补嵌；任务在管理器后台跑，关掉面板也会继续",
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					onClick: () => void load(),
					children: "刷新"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					onClick: onClose,
					children: "关闭"
				})] }),
				children: [
					error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-error",
						children: error
					}),
					health === null && error === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "读取中…"
					}),
					health !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-index-health",
						"data-tab": tab,
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-tabs",
								role: "tablist",
								"aria-label": "索引与嵌入分区",
								children: TAB_KEYS.map((key) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
									type: "button",
									role: "tab",
									"aria-selected": tab === key,
									className: "bc-tab",
									"data-active": tab === key || void 0,
									onClick: () => setTab(key),
									children: [
										TAB_LABELS[key],
										key === "crons" && cronAlerts > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: "bc-tab-dot",
											"data-tone": "warn",
											"aria-hidden": "true"
										}),
										key === "embed" && running && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: "bc-tab-dot",
											"aria-hidden": "true"
										})
									]
								}, key))
							}),
							tab === "overview" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IndexOverviewPanel, { health }),
							tab === "chunks" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IndexChunksPanel, { health }),
							tab === "crons" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IndexCronPanel, {
								health,
								busy,
								onPrune: pruneZombies
							}),
							tab === "embed" && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IndexEmbedPanel, {
								health,
								job,
								busy,
								running,
								onRun: run,
								onCancel: () => void cancel()
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/clipboard.ts
		/**
		* 剪贴板工具：优先 navigator.clipboard，失败时回退 textarea + execCommand。
		*/
		/**
		* 复制一段文本。
		* @param value - 待复制内容
		* @returns 是否复制成功
		*/
		async function copyText(value) {
			try {
				await navigator.clipboard.writeText(value);
				return true;
			} catch {}
			const area = document.createElement("textarea");
			area.value = value;
			area.setAttribute("readonly", "");
			area.style.position = "fixed";
			area.style.opacity = "0";
			document.body.appendChild(area);
			area.select();
			let copied = false;
			try {
				copied = document.execCommand("copy");
			} catch {
				copied = false;
			}
			area.remove();
			return copied;
		}
		//#endregion
		//#region src/ui/useCopy.ts
		/**
		* 复制反馈状态：成功后在 timeout 毫秒内返回 copied=true，供按钮显示「已复制」。
		*/
		/**
		* 渲染复制反馈状态。
		* @param timeout - 「已复制」保持的毫秒数
		* @returns copied 状态与 copy 函数
		*/
		function useCopy(timeout = 1600) {
			const [copied, setCopied] = (0, react.useState)(false);
			const timer = (0, react.useRef)(null);
			(0, react.useEffect)(() => () => {
				if (timer.current !== null) window.clearTimeout(timer.current);
			}, []);
			const copy = async (value) => {
				if (!await copyText(value)) return false;
				setCopied(true);
				if (timer.current !== null) window.clearTimeout(timer.current);
				timer.current = window.setTimeout(() => setCopied(false), timeout);
				return true;
			};
			return {
				copied,
				copy
			};
		}
		//#endregion
		//#region src/ui/AutoRecoverDialog.tsx
		/**
		* 自动恢复记录：崩溃自愈线程最近 20 次尝试的时间线。
		*
		* 数据来自管理器 `/auto-recover`（自愈线程每 20 秒巡视一次）；只读展示，
		* 不做任何操作。每条记录带单元名、尝试序号、结果、退出码与诊断包路径。
		*/
		/** 秒级时间戳 → 本地可读时间。 */
		function when(at) {
			const stamp = /* @__PURE__ */ new Date(at * 1e3);
			if (Number.isNaN(stamp.getTime())) return "—";
			return stamp.toLocaleString("zh-CN", { hour12: false });
		}
		/**
		* 渲染自愈记录对话框。
		* @param props - 关闭回调
		* @returns 对话框元素（挂载即拉一次，可手动刷新）
		*/
		function AutoRecoverDialog({ onClose }) {
			const { data: status, error, setError, reload } = useAsyncResource(loadAutoRecover);
			const { copied, copy } = useCopy(1500);
			const [armed, setArmed] = (0, react.useState)(null);
			const [busy, setBusy] = (0, react.useState)(false);
			const events = [...status?.events ?? []].reverse();
			const missingCount = events.filter((event) => event.bundle && event.bundle_exists === false).length;
			const counters = Object.entries(status?.counters ?? {}).filter(([, n]) => n > 0);
			const summary = counters.length === 0 ? "还没有发生过自动恢复" : counters.map(([unit, n]) => `${unit} × ${n}`).join(" · ");
			const runPrune = async (kind) => {
				setBusy(true);
				try {
					if (kind === "bundles") await pruneAutoRecoverBundles();
					else await pruneAutoRecoverEvents();
					setArmed(null);
					await reload();
				} catch (e) {
					setError(`清理失败：${reasonOf(e)}`);
				} finally {
					setBusy(false);
				}
			};
			const copyBundles = async () => {
				const paths = events.map((event) => event.bundle).filter((path) => Boolean(path));
				if (paths.length === 0) return;
				await copy(paths.join("\n"));
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Dialog, {
				open: true,
				onClose,
				title: "自动恢复记录",
				closeLabel: "关闭",
				description: `每小时最多 ${status?.max_per_hour ?? 3} 次 · 退避 ${(status?.backoff_s ?? [
					30,
					120,
					600
				]).join(" / ")} 秒`,
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					armed !== null ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "ghost",
						disabled: busy,
						onClick: () => void runPrune(armed),
						children: armed === "bundles" ? "确认清理旧包" : `确认清理 ${missingCount} 条`
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "ghost",
						disabled: busy,
						onClick: () => setArmed(null),
						children: "取消"
					})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "ghost",
						disabled: busy,
						onClick: () => setArmed("bundles"),
						children: "清理旧诊断包…"
					}), missingCount > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Button, {
						size: "sm",
						variant: "ghost",
						disabled: busy,
						onClick: () => setArmed("events"),
						children: [
							"清理失效记录（",
							missingCount,
							"）"
						]
					})] }),
					events.some((event) => event.bundle) && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "ghost",
						onClick: () => void copyBundles(),
						children: copied ? "已复制" : "复制诊断包路径"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "ghost",
						onClick: () => void reload(),
						children: "刷新"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "ghost",
						onClick: onClose,
						children: "关闭"
					})
				] }),
				children: [
					error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-error",
						children: error
					}),
					status === null && error === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "读取中…"
					}),
					status !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-auto",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-auto-summary",
								children: summary
							}),
							events.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-backup-empty",
								children: "没有恢复记录——进程都在正常运行。"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
								className: "bc-auto-list",
								children: events.map((event, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("li", {
									className: "bc-auto-row",
									"data-ok": event.ok ? "true" : "false",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: "bc-auto-main",
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "bc-auto-dot",
													"aria-hidden": "true"
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "bc-auto-unit",
													children: event.unit
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
													className: "bc-auto-attempt",
													children: [
														"第 ",
														event.attempt,
														" 次"
													]
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "bc-auto-ok",
													children: event.ok ? "已重启" : "重启失败"
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "bc-auto-time",
													children: when(event.at)
												})
											]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: "bc-auto-sub",
											children: [
												"退出码 ",
												event.exit_code ?? "—",
												event.error !== null && event.error !== void 0 ? ` · ${event.error}` : ""
											]
										}),
										event.bundle !== null && event.bundle !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: "bc-auto-bundle",
											title: event.bundle,
											children: event.bundle_exists === false ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
												className: "bc-auto-bundle-missing",
												children: ["诊断包已清理 · ", event.bundle]
											}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("a", {
												className: "bc-auto-bundle-link",
												href: diagnosticsFileUrl(event.bundle.split(/[\\/]/).pop() ?? event.bundle),
												download: true,
												children: event.bundle
											})
										})
									]
								}, `${event.unit}-${event.at}-${index}`))
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/checkup/format.ts
		/** 把毫秒格式化成一位小数的秒。 */
		function seconds(ms) {
			return ms === void 0 ? "—" : `${(ms / 1e3).toFixed(1)}s`;
		}
		/** 数字变化：上涨用 +，下降用 −，不变返回空。 */
		function diff(before, after) {
			if (before === null || before === void 0 || after === null || after === void 0) return "";
			const delta = after - before;
			if (delta === 0) return "";
			return delta > 0 ? `（+${delta}）` : `（${delta}）`;
		}
		/** 按天聚合历史：每天取最后一次。 */
		function aggregateDaily(history) {
			const byDay = /* @__PURE__ */ new Map();
			for (const item of history) {
				const day = item.at.slice(0, 10);
				const existing = byDay.get(day);
				if (existing === void 0 || item.at > existing.at) byDay.set(day, item);
			}
			return [...byDay.values()].sort((left, right) => left.at.localeCompare(right.at));
		}
		/** 生成三行趋势数据。 */
		function buildTrendRows(daily, report) {
			return [
				{
					label: "总表",
					values: daily.map((item) => item.total_tables).filter((value) => value !== null),
					current: report?.total_tables ?? null
				},
				{
					label: "待核实空表",
					values: daily.map((item) => item.empty),
					current: report?.empty_unknown.length ?? null
				},
				{
					label: "膨胀表",
					values: daily.map((item) => item.bloated),
					current: report?.bloated_tables.length ?? null
				}
			];
		}
		/** 复制摘要用的 Markdown。 */
		function buildSummary(result) {
			const report = result?.ok ? result.report : void 0;
			const orphans = report?.orphan_tables ?? [];
			const empty = report?.empty_unknown ?? [];
			const bloated = report?.bloated_tables ?? [];
			const previous = result?.previous ?? null;
			const lines = [`## 系统体检 ${result?.at ?? ""}`.trim(), ""];
			lines.push(`- 总表：${report?.total_tables ?? "—"}`);
			lines.push(`- 孤儿表：${orphans.length}`);
			lines.push(`- 待核实空表：${empty.length}${empty.length > 0 ? `（${empty.join("、")}）` : ""}`);
			const bloatText = bloated.map(([table, count]) => `${table} ${typeof count === "number" ? count.toLocaleString("zh-CN") : String(count)} 行`).join("、");
			lines.push(`- 膨胀表：${bloated.length}${bloatText === "" ? "" : `（${bloatText}）`}`);
			lines.push(`- 耗时：${seconds(result?.elapsed_ms)}`);
			if (previous !== null) lines.push(`- 较上次（${previous.at}）：总表 ${previous.total_tables ?? "—"} · 空表 ${previous.empty} · 膨胀 ${previous.bloated}`);
			return lines.join("\n");
		}
		//#endregion
		//#region src/ui/checkup/CheckupSummary.tsx
		/** 体检指标卡与「较上次」对比。 */
		/**
		* 渲染指标网格与对比行。
		* @param props - 体检结果
		* @returns 指标区元素
		*/
		function CheckupSummary({ result }) {
			const report = result?.ok ? result.report : void 0;
			if (report === void 0 || result === null) return null;
			const orphans = report.orphan_tables;
			const empty = report.empty_unknown;
			const bloated = report.bloated_tables;
			const previous = result.previous ?? null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-checkup-grid",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-checkup-cell",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "总表数" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: report.total_tables })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-checkup-cell",
						"data-tone": orphans.length > 0 ? "bad" : void 0,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "孤儿表" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: orphans.length })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-checkup-cell",
						"data-tone": empty.length > 0 ? "warn" : void 0,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "待核实空表" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: empty.length })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-checkup-cell",
						"data-tone": bloated.length > 0 ? "warn" : void 0,
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "膨胀表" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: bloated.length })]
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-checkup-cell",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "耗时" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: seconds(result.elapsed_ms) })]
					})
				]
			}), previous !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-checkup-delta",
				children: [
					"较上次（",
					previous.at,
					"）：总表 ",
					previous.total_tables ?? "—",
					" → ",
					report.total_tables,
					diff(previous.total_tables, report.total_tables),
					" · ",
					"孤儿 ",
					previous.orphan,
					" → ",
					orphans.length,
					diff(previous.orphan, orphans.length),
					" · ",
					"空表 ",
					previous.empty,
					" → ",
					empty.length,
					diff(previous.empty, empty.length),
					" · ",
					"膨胀 ",
					previous.bloated,
					" → ",
					bloated.length,
					diff(previous.bloated, bloated.length)
				]
			})] });
		}
		//#endregion
		//#region src/ui/checkup/CheckupTables.tsx
		/** 体检问题清单：孤儿表、待核实空表（源码引用）、膨胀表（列结构）。 */
		/** 一个可展开的膨胀表行：点开列结构。 */
		function BloatRow({ name, count, info, open, busy, onToggle }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-checkup-bloat",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
					type: "button",
					className: "bc-checkup-row bc-checkup-row-btn",
					"aria-expanded": open,
					onClick: onToggle,
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "bc-cron-name",
						children: name
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [typeof count === "number" ? count.toLocaleString("zh-CN") : String(count), " 行"] })]
				}), open && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-checkup-columns",
					children: [
						busy && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-index-note",
							children: "读取列结构…"
						}),
						!busy && info?.ok === false && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-backup-error",
							children: info.error ?? "读取失败"
						}),
						!busy && info?.ok === true && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "bc-index-note",
								children: [
									"共 ",
									info.columns?.length ?? 0,
									" 列 · ",
									info.rows?.toLocaleString("zh-CN"),
									" 行"
								]
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-checkup-tags",
								children: (info.columns ?? []).map((column) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "bc-checkup-tag",
									title: `${column.type || "ANY"}${column.notnull ? " NOT NULL" : ""}${column.pk ? " PRIMARY KEY" : ""}`,
									children: [column.name, /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "bc-checkup-tag-type",
										children: [column.type || "—", column.pk ? " · pk" : ""]
									})]
								}, column.name))
							}),
							((info.indexes ?? []).length > 0 || (info.triggers ?? []).length > 0) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-checkup-index",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "bc-index-note",
										children: [
											"索引 ",
											info.indexes?.length ?? 0,
											" 个",
											(info.triggers ?? []).length > 0 ? ` · 触发器 ${info.triggers?.length}` : ""
										]
									}),
									(info.indexes ?? []).length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-checkup-tag",
										"data-tone": "warn",
										children: "无索引，可考虑补"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
										className: "bc-checkup-tags",
										children: (info.indexes ?? []).map((index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: "bc-checkup-tag",
											children: [
												index.name,
												index.unique ? " · unique" : "",
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "bc-checkup-tag-type",
													children: index.columns.join(", ")
												})
											]
										}, index.name))
									})
								]
							})
						] })
					]
				})]
			});
		}
		/**
		* 渲染问题清单。
		* @param props - 体检报告
		* @returns 问题清单元素
		*/
		function CheckupTables({ report }) {
			const [tables, setTables] = (0, react.useState)({});
			const [openTable, setOpenTable] = (0, react.useState)(null);
			const [tableBusy, setTableBusy] = (0, react.useState)(null);
			const [usage, setUsage] = (0, react.useState)({});
			const [openUsage, setOpenUsage] = (0, react.useState)(null);
			const [usageBusy, setUsageBusy] = (0, react.useState)(null);
			const orphans = report.orphan_tables;
			const empty = report.empty_unknown;
			const bloated = report.bloated_tables;
			const toggleTable = async (name) => {
				if (openTable === name) {
					setOpenTable(null);
					return;
				}
				setOpenTable(name);
				if (tables[name] !== void 0) return;
				setTableBusy(name);
				try {
					const info = await loadTableInfo(name);
					setTables((prev) => ({
						...prev,
						[name]: info
					}));
				} catch (e) {
					setTables((prev) => ({
						...prev,
						[name]: {
							ok: false,
							error: reasonOf(e)
						}
					}));
				} finally {
					setTableBusy(null);
				}
			};
			const toggleUsage = async (name) => {
				if (openUsage === name) {
					setOpenUsage(null);
					return;
				}
				setOpenUsage(name);
				if (usage[name] !== void 0) return;
				setUsageBusy(name);
				try {
					const info = await loadTableUsage(name);
					setUsage((prev) => ({
						...prev,
						[name]: info
					}));
				} catch (e) {
					setUsage((prev) => ({
						...prev,
						[name]: {
							ok: false,
							error: reasonOf(e)
						}
					}));
				} finally {
					setUsageBusy(null);
				}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				orphans.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: "bc-checkup-section",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: "孤儿表（空 + 无写路径，可 DROP）" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-checkup-tags",
						children: orphans.map((table) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-checkup-tag",
							"data-tone": "bad",
							children: table
						}, table))
					})]
				}),
				empty.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: "bc-checkup-section",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: "待核实空表（空 + 有写路径，点击看源码引用）" }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
							className: "bc-checkup-tags",
							children: empty.map((table) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "bc-checkup-tag bc-checkup-tag-btn",
								"data-tone": "warn",
								"aria-expanded": openUsage === table,
								onClick: () => void toggleUsage(table),
								children: table
							}, table))
						}),
						openUsage !== null && empty.includes(openUsage) && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-checkup-usage",
							children: [
								usageBusy === openUsage && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "bc-index-note",
									children: "扫描源码引用…"
								}),
								usageBusy !== openUsage && usage[openUsage]?.ok === false && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "bc-backup-error",
									children: usage[openUsage]?.error ?? "扫描失败"
								}),
								usageBusy !== openUsage && usage[openUsage]?.ok === true && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "bc-index-note",
										children: [
											openUsage,
											" · 扫描 ",
											usage[openUsage]?.scanned,
											" 个文件 · ",
											(usage[openUsage]?.matches ?? []).length,
											" 处引用"
										]
									}),
									(usage[openUsage]?.matches ?? []).length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-index-note",
										children: "没有找到引用"
									}),
									(usage[openUsage]?.matches ?? []).map((match) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "bc-checkup-usage-row",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: "bc-checkup-use-file",
											children: [
												match.file,
												":",
												match.line
											]
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("code", { children: match.text })]
									}, `${match.file}:${match.line}`))
								] })
							]
						})
					]
				}),
				bloated.length > 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
					className: "bc-checkup-section",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("h4", { children: "膨胀表（行数超过 10 万，点开看列结构）" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-checkup-list",
						children: bloated.map(([table, count]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(BloatRow, {
							name: String(table),
							count: count ?? "—",
							info: tables[String(table)],
							open: openTable === String(table),
							busy: tableBusy === String(table),
							onToggle: () => void toggleTable(String(table))
						}, String(table)))
					})]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-index-sample",
					children: [
						"已知事件驱动空表 ",
						report.known_event_driven,
						" 个（列在 system_checkup.py 的白名单里，属正常）"
					]
				})
			] });
		}
		//#endregion
		//#region src/ui/DownloadIcon.tsx
		/** 下载图标（24 viewBox / stroke 1.7，与其它图标同规格）。 */
		function DownloadIcon({ size = 16 }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
				width: size,
				height: size,
				viewBox: "0 0 24 24",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: "1.7",
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M12 4v10.5" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "m7.5 10.5 4.5 4.5 4.5-4.5" }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", { d: "M5 19.5h14" })
				]
			});
		}
		//#endregion
		//#region src/ui/checkup/CheckupHistory.tsx
		/** 体检历史：按天聚合、趋势、导出与清空。 */
		/** 一条历史记录的摘要行。 */
		function HistoryRow({ item }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-checkup-history-row",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "bc-checkup-history-at",
						children: item.at
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["总表 ", item.total_tables ?? "—"] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["孤儿 ", item.orphan] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["空表 ", item.empty] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["膨胀 ", item.bloated] })
				]
			});
		}
		/**
		* 渲染历史体检区。
		* @param props - 历史记录、清空回调与错误上报
		* @returns 历史区元素
		*/
		function CheckupHistory({ history, report, clearing, onClear, onError }) {
			const [armedClear, setArmedClear] = (0, react.useState)(false);
			const [exported, setExported] = (0, react.useState)(null);
			const daily = aggregateDaily(history);
			const trendRows = buildTrendRows(daily, report);
			if (history.length === 0) return null;
			const clear = async () => {
				try {
					await onClear();
					setArmedClear(false);
				} catch (e) {
					onError(e instanceof Error ? e.message : String(e));
				}
			};
			const exportCsv = () => {
				downloadCsv(`brain-checkup-${todayStamp()}.csv`, [
					"at",
					"total_tables",
					"orphan",
					"empty",
					"bloated"
				], history.map((item) => [
					item.at,
					item.total_tables ?? "",
					item.orphan,
					item.empty,
					item.bloated
				]));
			};
			const exportJson = () => {
				downloadJson(`brain-checkup-history-${todayStamp()}.json`, {
					exported_at: (/* @__PURE__ */ new Date()).toISOString(),
					count: history.length,
					history
				});
			};
			const flashExported = (kind) => {
				setExported(kind);
				window.setTimeout(() => setExported(null), 1500);
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("details", {
				className: "bc-checkup-history",
				children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("summary", { children: [
						"历史体检（",
						history.length,
						" 条 / ",
						daily.length,
						" 天）"
					] }),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-checkup-history-actions",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
								label: "导出 CSV",
								icon: DownloadIcon,
								disabled: history.length === 0,
								onClick: () => {
									exportCsv();
									flashExported("CSV");
								}
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
								label: "导出 JSON",
								icon: DownloadIcon,
								disabled: history.length === 0,
								onClick: () => {
									exportJson();
									flashExported("JSON");
								}
							}),
							exported !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
								className: "bc-index-note",
								children: ["已导出 ", exported]
							}),
							armedClear ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "ghost",
								disabled: clearing,
								onClick: () => void clear(),
								children: "确认清空"
							}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "ghost",
								disabled: clearing,
								onClick: () => setArmedClear(false),
								children: "取消"
							})] }) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
								size: "sm",
								variant: "ghost",
								disabled: clearing,
								onClick: () => setArmedClear(true),
								children: "清空历史"
							})
						]
					}),
					daily.length >= 2 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-checkup-trend",
						children: trendRows.map((row) => {
							const min = row.values.length > 0 ? Math.min(...row.values) : null;
							const max = row.values.length > 0 ? Math.max(...row.values) : null;
							return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-checkup-trend-row",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: row.label }),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Sparkline, {
										values: row.values,
										height: 18,
										className: "bc-checkup-spark"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-checkup-trend-range",
										children: min === null ? "—" : `${min}–${max}`
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: row.current ?? "—" })
								]
							}, row.label);
						})
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-checkup-history-list",
						children: [...daily].reverse().map((item) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(HistoryRow, { item }, `day-${item.at}`))
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-index-note",
						children: [
							history.length,
							" 条记录按天聚合为 ",
							daily.length,
							" 天（列表与趋势都显示每天最后一次）"
						]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/checkup/useSystemCheckup.ts
		/** 体检数据：跑检查、清空历史并重跑。 */
		/**
		* 管理体检结果。
		* @returns 结果、运行状态与动作
		*/
		function useSystemCheckup() {
			const [result, setResult] = (0, react.useState)(null);
			const [running, setRunning] = (0, react.useState)(false);
			const [error, setError] = (0, react.useState)(null);
			const [clearing, setClearing] = (0, react.useState)(false);
			const run = (0, react.useCallback)(async () => {
				setRunning(true);
				setError(null);
				try {
					setResult(await loadSystemCheckup());
				} catch (e) {
					setError(reasonOf(e));
					setResult(null);
				} finally {
					setRunning(false);
				}
			}, []);
			(0, react.useEffect)(() => {
				run();
			}, [run]);
			return {
				result,
				running,
				error,
				clearing,
				setError,
				run,
				clearHistory: (0, react.useCallback)(async () => {
					setClearing(true);
					try {
						await clearCheckupHistory();
						await run();
					} catch (e) {
						setError(`清空失败：${reasonOf(e)}`);
					} finally {
						setClearing(false);
					}
				}, [run])
			};
		}
		//#endregion
		//#region src/ui/SystemCheckupDialog.tsx
		/**
		* 系统体检：跑 `tools/system_checkup.py --json` 的四类只读检查。
		*
		* 空表 / 孤儿表 / 膨胀表来自 sqlite 统计与源码 grep，约 2 秒；结果只读展示，
		* 不提供任何清理动作（DROP 表这类操作留给命令行）。每次体检会留一行摘要，
		* 本对话框展示「较上次」对比与最近几次历史；膨胀表可下钻看列结构与行数。
		*/
		/**
		* 渲染系统体检对话框。
		* @param props - 关闭回调
		* @returns 对话框元素（挂载即跑一次，可重跑）
		*/
		function SystemCheckupDialog({ onClose }) {
			const { result, running, error, clearing, setError, run, clearHistory } = useSystemCheckup();
			const { copied, copy } = useCopy();
			const [menuOpen, setMenuOpen] = (0, react.useState)(false);
			const report = result?.ok ? result.report : void 0;
			const history = result?.history ?? [];
			const problemCount = report === void 0 ? 0 : report.orphan_tables.length + report.empty_unknown.length + report.bloated_tables.length;
			const copySummary = async () => {
				if (!await copy(buildSummary(result))) setError("复制失败：浏览器拒绝了剪贴板写入");
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Dialog, {
				open: true,
				onClose,
				title: "系统体检",
				closeLabel: "关闭",
				description: "只读检查：空表 / 孤儿表 / 膨胀表；不会修改任何数据",
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "ghost",
						disabled: running,
						onClick: () => void copySummary(),
						children: copied ? "已复制" : "复制摘要"
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Menu, {
						open: menuOpen,
						anchor: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
							size: "sm",
							variant: "ghost",
							className: "bc-icon-btn",
							icon: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconEllipsis, { size: 16 }),
							"aria-label": "更多体检操作",
							"aria-haspopup": "menu",
							"aria-expanded": menuOpen,
							disabled: running,
							onClick: () => setMenuOpen((value) => !value)
						}),
						items: [{
							id: "rerun",
							label: "重新体检"
						}],
						onSelect: (id) => {
							setMenuOpen(false);
							if (id === "rerun") run();
						},
						onClose: () => setMenuOpen(false),
						align: "end",
						side: "bottom",
						portal: true
					}),
					/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "ghost",
						onClick: onClose,
						children: "关闭"
					})
				] }),
				children: [
					error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-error",
						children: error
					}),
					result !== null && !result.ok && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-error",
						children: result.error ?? "体检失败"
					}),
					running && result === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "体检中…（约 2 秒）"
					}),
					report !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-checkup",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CheckupSummary, { result }),
							problemCount === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-backup-done",
								role: "status",
								children: "没有发现需要处理的问题。"
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CheckupTables, { report }),
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(CheckupHistory, {
								history,
								report,
								clearing,
								onClear: clearHistory,
								onError: setError
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/StorageDialog.tsx
		/**
		* 存储概览：回答「磁盘被谁吃了」。
		*
		* 数据来自管理器 `/storage/summary`（纯只读 stat 统计）；按大小降序展示
		* 各目录/数据库文件的占用、文件数与最近修改时间，并给出磁盘剩余。
		* 不提供删除动作——清理入口仍在 ⋯ 菜单的「清理备份…」「清理缓存…」。
		*/
		/** 字节数格式化成 B/KB/MB/GB/TB。 */
		function human(bytes) {
			if (bytes === null || bytes === void 0) return "—";
			const units = [
				"B",
				"KB",
				"MB",
				"GB",
				"TB"
			];
			let value = bytes;
			let index = 0;
			while (value >= 1024 && index < units.length - 1) {
				value /= 1024;
				index += 1;
			}
			const digits = index === 0 || value >= 100 ? 0 : 1;
			return `${value.toFixed(digits)} ${units[index]}`;
		}
		/**
		* 渲染存储概览对话框。
		* @param props - 关闭回调
		* @returns 对话框元素（挂载即拉一次，可刷新）
		*/
		function StorageDialog({ onClose }) {
			const [summary, setSummary] = (0, react.useState)(null);
			const [error, setError] = (0, react.useState)(null);
			const [busy, setBusy] = (0, react.useState)(false);
			const load = async () => {
				setBusy(true);
				try {
					setSummary(await loadStorageSummary());
					setError(null);
				} catch (e) {
					setError(reasonOf(e));
				} finally {
					setBusy(false);
				}
			};
			(0, react.useEffect)(() => {
				load();
			}, []);
			const items = summary?.items ?? [];
			const largest = items.reduce((max, item) => Math.max(max, item.bytes), 0);
			const total = summary?.total_bytes ?? 0;
			const free = summary?.disk?.free_bytes ?? null;
			const diskTotal = summary?.disk?.total_bytes ?? null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Dialog, {
				open: true,
				onClose,
				title: "存储概览",
				closeLabel: "关闭",
				description: "只读统计：目录大小、文件数与磁盘剩余；不会删除任何文件",
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					disabled: busy,
					onClick: () => void load(),
					children: busy ? "统计中…" : "刷新"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					onClick: onClose,
					children: "关闭"
				})] }),
				children: [
					error !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-error",
						children: error
					}),
					summary === null && error === null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "统计中…"
					}),
					summary !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-storage",
						children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-storage-summary",
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "bc-storage-total",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "合计占用" }), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: human(total) })]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "bc-storage-total",
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "磁盘可用 / 总容量" }), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("strong", {
											className: free !== null && free < 10 * 1024 ** 3 ? "bc-index-warn" : "",
											children: [human(free), diskTotal !== null ? ` / ${human(diskTotal)}` : ""]
										})]
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
										className: "bc-storage-time",
										children: ["统计于 ", summary.generated_at]
									})
								]
							}),
							items.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-backup-empty",
								children: "没有可统计的目录。"
							}),
							items.map((item) => {
								const share = total > 0 ? item.bytes / total * 100 : 0;
								const width = largest > 0 ? item.bytes / largest * 100 : 0;
								return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
									className: "bc-storage-row",
									children: [
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: "bc-storage-head",
											children: [
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
													className: "bc-storage-label",
													title: item.path,
													children: item.label
												}),
												/* @__PURE__ */ (0, react_jsx_runtime.jsx)("strong", { children: human(item.bytes) }),
												/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
													className: "bc-storage-share",
													children: [share.toFixed(share >= 10 ? 0 : 1), "%"]
												})
											]
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
											className: "bc-storage-bar",
											role: "img",
											"aria-label": `${item.label} 占最大项的 ${width.toFixed(0)}%`,
											children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
												className: "bc-storage-fill",
												style: { width: `${width}%` }
											})
										}),
										/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
											className: "bc-storage-meta",
											children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: [item.files, " 个文件"] }), item.modified_at !== null && item.modified_at !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", { children: ["最近修改 ", item.modified_at] })]
										})
									]
								}, item.key);
							}),
							/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-storage-hint",
								children: [
									"阈值（当前 可用 < ",
									summary.thresholds?.warn_gb ?? "—",
									" GB / 占比 < ",
									summary.thresholds?.critical_percent ?? "—",
									"%）在顶部「设置」页调整。 清理入口在 ⋯ 菜单：「清理备份…」「清理缓存…」「自动恢复记录… → 清理旧诊断包」。"
								]
							})
						]
					})
				]
			});
		}
		//#endregion
		//#region src/ui/DependencyDialog.tsx
		/**
		* 依赖关系拓扑：把 `/units` 里的 depends 画成图。
		*
		* 按分组纵向排列节点，箭头从「被依赖的单元」指向「依赖它的单元」；
		* 悬停边或底部依赖行会高亮对应边与两端节点；支持放大/缩小/重置（viewBox）。
		* 点击节点打开该单元的详情。
		*/
		const NODE_W = 150;
		const NODE_H = 30;
		const COL_W = 190;
		const ROW_H = 44;
		const PAD = 20;
		const ZOOM_MIN = .6;
		const ZOOM_MAX = 3;
		const ZOOM_STEP = .25;
		/** 把缩放值夹在允许范围内。 */
		function clampZoom(value) {
			return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));
		}
		/**
		* 渲染依赖关系对话框。
		* @param props - 单元列表、节点点击回调与关闭回调
		* @returns 对话框元素
		*/
		function DependencyDialog({ units, onOpenUnit, onClose }) {
			const [zoom, setZoom] = (0, react.useState)(1);
			const [activeEdge, setActiveEdge] = (0, react.useState)(null);
			const [hoverNode, setHoverNode] = (0, react.useState)(null);
			const groups = Array.from(new Set(units.map((unit) => unit.group)));
			const layouts = /* @__PURE__ */ new Map();
			for (const [column, group] of groups.entries()) units.filter((unit) => unit.group === group).forEach((unit, row) => layouts.set(unit.name, {
				x: PAD + column * COL_W,
				y: PAD + row * ROW_H
			}));
			const edges = units.flatMap((unit) => (unit.depends ?? []).filter((dependency) => layouts.has(dependency)).map((dependency) => ({
				from: dependency,
				to: unit.name
			})));
			const rows = Math.max(1, ...groups.map((group) => units.filter((unit) => unit.group === group).length));
			const width = PAD * 2 + Math.max(1, groups.length) * COL_W;
			const height = PAD * 2 + rows * ROW_H;
			const nodeEdgeIndexes = hoverNode === null ? [] : edges.map((edge, index) => edge.from === hoverNode || edge.to === hoverNode ? index : -1).filter((index) => index >= 0);
			const isEdgeActive = (index) => activeEdge === index || nodeEdgeIndexes.includes(index);
			const activeNodeNames = /* @__PURE__ */ new Set();
			if (activeEdge !== null) {
				const edge = edges[activeEdge];
				if (edge !== void 0) {
					activeNodeNames.add(edge.from);
					activeNodeNames.add(edge.to);
				}
			}
			const vbWidth = width / zoom;
			const vbHeight = height / zoom;
			const viewBox = `${(width - vbWidth) / 2} ${(height - vbHeight) / 2} ${vbWidth} ${vbHeight}`;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Dialog, {
				open: true,
				onClose,
				title: "依赖关系",
				closeLabel: "关闭",
				description: "箭头指向依赖方（A 依赖 B 时画 B → A）；悬停边/下方清单可高亮，点击节点查看详情",
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					onClick: onClose,
					children: "关闭"
				}),
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-dependency",
					children: units.length === 0 ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
						className: "bc-backup-empty",
						children: "没有单元数据。"
					}) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-dep-zoom",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									"aria-label": "缩小",
									onClick: () => setZoom((value) => clampZoom(value - ZOOM_STEP)),
									children: "缩小"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "bc-dep-zoom-value",
									children: [zoom.toFixed(2), "×"]
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									"aria-label": "放大",
									onClick: () => setZoom((value) => clampZoom(value + ZOOM_STEP)),
									children: "放大"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									onClick: () => setZoom(1),
									children: "重置"
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
							className: "bc-dep-graph",
							viewBox,
							width: "100%",
							role: "img",
							"aria-label": "服务依赖图",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("defs", { children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("marker", {
									id: "bc-dep-arrow",
									markerWidth: "8",
									markerHeight: "8",
									refX: "6",
									refY: "3",
									orient: "auto",
									children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										d: "M0,0 L6,3 L0,6 Z",
										fill: "currentColor"
									})
								}) }),
								edges.map((edge, index) => {
									const from = layouts.get(edge.from);
									const to = layouts.get(edge.to);
									if (from === void 0 || to === void 0) return null;
									const x1 = from.x + NODE_W;
									const y1 = from.y + NODE_H / 2;
									const x2 = to.x;
									const y2 = to.y + NODE_H / 2;
									const bend = Math.max(24, Math.abs(x2 - x1) / 2);
									const d = `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`;
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										className: "bc-dep-edge",
										"data-active": isEdgeActive(index) || void 0,
										d,
										markerEnd: "url(#bc-dep-arrow)"
									}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
										className: "bc-dep-edge-hit",
										"data-index": index,
										d,
										onMouseEnter: () => setActiveEdge(index),
										onMouseLeave: () => setActiveEdge(null)
									})] }, `${edge.from}-${edge.to}-${index}`);
								}),
								groups.map((group, column) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
									className: "bc-dep-group",
									x: PAD + column * COL_W,
									y: 12,
									children: group
								}, group)),
								units.map((unit) => {
									const position = layouts.get(unit.name);
									if (position === void 0) return null;
									const label = unit.name.length > 18 ? `${unit.name.slice(0, 17)}…` : unit.name;
									const active = activeNodeNames.has(unit.name) || hoverNode === unit.name;
									return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("g", {
										className: "bc-dep-node",
										"data-running": unit.running ? "true" : "false",
										"data-active": active || void 0,
										transform: `translate(${position.x},${position.y})`,
										role: "button",
										tabIndex: 0,
										onMouseEnter: () => setHoverNode(unit.name),
										onMouseLeave: () => setHoverNode(null),
										onClick: () => onOpenUnit(unit.name),
										onKeyDown: (event) => {
											if (event.key === "Enter" || event.key === " ") onOpenUnit(unit.name);
										},
										children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("rect", {
											width: NODE_W,
											height: NODE_H,
											rx: "7"
										}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("text", {
											x: "10",
											y: "19",
											children: label
										})]
									}, unit.name);
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-dep-list",
							children: [edges.length === 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-index-note",
								children: "这些单元没有声明 depends。"
							}), edges.slice(0, 60).map((edge, index) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-dep-row",
								"data-active": activeEdge === index || void 0,
								onMouseEnter: () => setActiveEdge(index),
								onMouseLeave: () => setActiveEdge(null),
								children: [
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-dep-from",
										children: edge.from
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-dep-arrow",
										children: "→"
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
										className: "bc-dep-to",
										children: edge.to
									}),
									/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
										className: "bc-dep-note",
										children: [
											edge.to,
											" 依赖 ",
											edge.from
										]
									})
								]
							}, `${edge.from}-${edge.to}-row-${index}`))]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-index-note",
							children: [
								units.length,
								" 个单元 · ",
								edges.length,
								" 条依赖 · ",
								groups.length,
								" 个分组"
							]
						})
					] })
				})
			});
		}
		//#endregion
		//#region src/ui/trend/chartMath.ts
		/** 把缩放窗口夹到合法范围；窗口至少 2 个点。 */
		function clampView(start, end, total) {
			const size = Math.max(2, Math.min(total, end - start + 1));
			const safeStart = Math.max(0, Math.min(total - size, start));
			return {
				start: safeStart,
				end: safeStart + size - 1
			};
		}
		//#endregion
		//#region src/ui/trend/TrendChart.tsx
		/** 趋势图：SVG 折线/面积/阈值线、悬停标记与坐标轴。 */
		/**
		* 渲染趋势图主体。
		* @param props - 图表状态、指标与阈值
		* @returns 图表元素
		*/
		function TrendChart({ chart, metric, threshold, thresholdY, tagY, overThreshold }) {
			const { visible, count, hover, xAt, yAt, line, area, chartRef } = chart;
			const first = visible[0];
			const latest = count > 0 ? visible[count - 1] ?? null : null;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					ref: chartRef,
					className: "bc-trend-chart",
					onMouseMove: chart.handleMove,
					onMouseLeave: () => chart.setHover(null),
					onPointerDown: chart.handlePointerDown,
					onPointerMove: chart.handlePointerMove,
					onPointerUp: chart.handlePointerUp,
					onPointerCancel: chart.handlePointerUp,
					onDoubleClick: chart.resetZoom,
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("svg", {
							viewBox: `0 0 600 170`,
							width: "100%",
							height: "170",
							preserveAspectRatio: "none",
							role: "img",
							"aria-label": `${metric.label}趋势图`,
							children: [
								count > 1 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
									d: area,
									className: "bc-trend-area"
								}),
								threshold !== void 0 && thresholdY !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
									x1: 0,
									x2: 600,
									y1: thresholdY,
									y2: thresholdY,
									className: "bc-trend-threshold",
									vectorEffect: "non-scaling-stroke"
								}),
								count > 1 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("path", {
									d: line,
									className: "bc-trend-line",
									vectorEffect: "non-scaling-stroke"
								}),
								hover !== null && visible[hover] !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("line", {
									x1: xAt(hover),
									x2: xAt(hover),
									y1: 0,
									y2: 170,
									className: "bc-trend-guide",
									vectorEffect: "non-scaling-stroke"
								})
							]
						}),
						hover !== null && visible[hover] !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-trend-marker",
							style: {
								left: `${xAt(hover) / 600 * 100}%`,
								top: `${yAt(visible[hover].value) / 170 * 100}%`
							}
						}),
						count === 1 && visible[0] !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-trend-marker",
							style: {
								left: "50%",
								top: `${yAt(visible[0].value) / 170 * 100}%`
							}
						}),
						threshold !== void 0 && thresholdY !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: `bc-trend-threshold-tag${overThreshold ? " bc-trend-threshold-tag-over" : ""}`,
							style: { top: `${(tagY ?? thresholdY) / 170 * 100}%` },
							children: [
								overThreshold ? "已超告警线" : "告警线",
								" ",
								metric.format(threshold)
							]
						})
					]
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-trend-axis",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: first !== void 0 ? shortDate(first.ts) : "—" }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: count > 0 ? `最高 ${metric.format(chart.max)} · 最低 ${metric.format(chart.min)}` : "" }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: latest !== null ? shortDate(latest.ts) : "—" })
					]
				}),
				count < 2 ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-trend-empty",
					children: [
						"数据不足：当前窗口只有 ",
						count,
						" 个采样点。管理器每小时采一次，攒两次就会有折线。"
					]
				}) : /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-trend-hint",
					children: "滚轮缩放 · 拖拽平移 · 双击重置"
				})
			] });
		}
		//#endregion
		//#region src/ui/trend/useTrendChart.ts
		/** 趋势图交互状态：序列、可见窗口、缩放/拖拽/悬停。 */
		/**
		* 管理趋势图状态。
		* @param metric - 指标定义
		* @param points - 全部采样点（升序）
		* @param days - 时间窗口天数
		* @returns 图表状态与事件
		*/
		function useTrendChart(metric, points, days) {
			const [hover, setHover] = (0, react.useState)(null);
			const [zoom, setZoom] = (0, react.useState)(null);
			const chartRef = (0, react.useRef)(null);
			const dragRef = (0, react.useRef)(null);
			const series = (0, react.useMemo)(() => {
				const cutoff = Date.now() - days * 864e5;
				return points.map((point) => ({
					ts: point.ts,
					value: point[metric.key]
				})).filter((point) => point.value !== null && Number.isFinite(parseTs(point.ts)) && parseTs(point.ts) >= cutoff);
			}, [
				points,
				days,
				metric.key
			]);
			const total = series.length;
			const view = zoom === null ? {
				start: 0,
				end: Math.max(0, total - 1)
			} : clampView(zoom.start, zoom.end, total);
			const visible = total === 0 ? [] : series.slice(view.start, view.end + 1);
			const count = visible.length;
			const values = visible.map((point) => point.value);
			const min = count > 0 ? Math.min(...values) : 0;
			const max = count > 0 ? Math.max(...values) : 0;
			const span = max - min || 1;
			const xAt = (index) => count <= 1 ? 600 / 2 : index / (count - 1) * 600;
			const yAt = (value) => 156 - (value - min) / span * 142;
			const plotPoints = visible.map((point, index) => ({
				x: xAt(index),
				y: yAt(point.value)
			}));
			const line = smoothPath(plotPoints);
			const area = smoothAreaPath(plotPoints, 170);
			const zoomed = zoom !== null && view.end - view.start + 1 < total;
			(0, react.useEffect)(() => {
				const element = chartRef.current;
				if (element === null) return;
				const handleWheel = (event) => {
					if (total < 3) return;
					event.preventDefault();
					const rect = element.getBoundingClientRect();
					const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
					const currentCount = view.end - view.start + 1;
					const factor = event.deltaY > 0 ? 1.3 : 1 / 1.3;
					const nextCount = Math.max(2, Math.min(total, Math.round(currentCount * factor)));
					if (nextCount >= total) {
						setZoom(null);
						return;
					}
					const cursorIndex = view.start + ratio * (currentCount - 1);
					const start = Math.round(cursorIndex - ratio * (nextCount - 1));
					setZoom(clampView(start, start + nextCount - 1, total));
				};
				element.addEventListener("wheel", handleWheel, { passive: false });
				return () => element.removeEventListener("wheel", handleWheel);
			}, [
				total,
				view.start,
				view.end
			]);
			(0, react.useEffect)(() => {
				setZoom(null);
				setHover(null);
			}, [days, metric.key]);
			const handleMove = (event) => {
				if (count === 0) return;
				const rect = event.currentTarget.getBoundingClientRect();
				const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
				setHover(Math.round(ratio * (count - 1)));
			};
			const handlePointerDown = (event) => {
				if (total < 3) return;
				dragRef.current = {
					x: event.clientX,
					start: view.start,
					end: view.end
				};
				event.currentTarget.setPointerCapture(event.pointerId);
			};
			const handlePointerMove = (event) => {
				const drag = dragRef.current;
				if (drag === null) return;
				const rect = chartRef.current?.getBoundingClientRect();
				if (rect === void 0) return;
				const size = drag.end - drag.start + 1;
				const shift = Math.round((drag.x - event.clientX) / rect.width * size);
				const start = Math.max(0, Math.min(total - size, drag.start + shift));
				setZoom(start === 0 && size >= total ? null : clampView(start, start + size - 1, total));
			};
			const handlePointerUp = () => {
				dragRef.current = null;
			};
			const resetZoom = () => {
				setZoom(null);
				setHover(null);
			};
			return {
				total,
				view,
				visible,
				count,
				min,
				max,
				xAt,
				yAt,
				line,
				area,
				zoomed,
				hover,
				setHover,
				chartRef,
				handleMove,
				handlePointerDown,
				handlePointerMove,
				handlePointerUp,
				resetZoom
			};
		}
		//#endregion
		//#region src/ui/TrendDialog.tsx
		/**
		* 指标趋势对话框：点指标卡打开，默认 30 天，可切 7 / 30 / 90 / 365 天。
		*
		* 数据来自 `/status/history`（管理器每 6 小时采一次 metrics_snapshots）。
		* 图上支持滚轮缩放（以光标为中心）、拖拽平移、双击重置；悬停读出该采样点日期与数值。
		* 点数不足时明确提示「数据不足」，不画一条假线。失败边指标额外给一个「查看明细」入口。
		*/
		/** 可选时间窗口（天）。 */
		const RANGES = [
			{
				days: 7,
				label: "7 天"
			},
			{
				days: 30,
				label: "30 天"
			},
			{
				days: 90,
				label: "90 天"
			},
			{
				days: 365,
				label: "365 天"
			}
		];
		/**
		* 渲染指标趋势对话框。
		* @param props - 指标、采样点与回调
		* @returns 对话框元素（挂载即打开）
		*/
		function TrendDialog({ metric, points, onOpenFailed, onClose }) {
			const [days, setDays] = (0, react.useState)(30);
			const [limits, setLimits] = (0, react.useState)(null);
			const [limitOpen, setLimitOpen] = (0, react.useState)(false);
			const [draft, setDraft] = (0, react.useState)("");
			const [limitError, setLimitError] = (0, react.useState)(null);
			const chart = useTrendChart(metric, points, days);
			const { visible, count, hover, zoomed } = chart;
			(0, react.useEffect)(() => {
				(async () => {
					try {
						setLimits((await loadTrendThresholds()).thresholds);
					} catch {
						setLimits(null);
					}
				})();
			}, []);
			const saveLimit = async (clear) => {
				const value = clear ? null : Number(draft);
				if (!clear && (draft.trim() === "" || !Number.isFinite(value) || value <= 0)) {
					setLimitError("请输入正数");
					return;
				}
				try {
					const result = await saveTrendThreshold(metric.key, value);
					if (!result.ok) {
						setLimitError(result.error ?? "保存失败");
						return;
					}
					if (result.thresholds !== void 0) setLimits(result.thresholds);
					setLimitOpen(false);
					setLimitError(null);
				} catch (e) {
					setLimitError(reasonOf(e));
				}
			};
			const latest = count > 0 ? visible[count - 1] ?? null : null;
			const change = (() => {
				if (latest === null || count < 2) return null;
				const target = Date.now() - 864e5;
				let best = visible[0];
				let bestDistance = Math.abs(parseTs(best.ts) - target);
				for (const point of visible) {
					const distance = Math.abs(parseTs(point.ts) - target);
					if (distance < bestDistance) {
						best = point;
						bestDistance = distance;
					}
				}
				const older = bestDistance <= 6 * 36e5;
				const base = older ? best : visible[count - 2] ?? best;
				const delta = latest.value - base.value;
				return {
					delta,
					percent: base.value === 0 ? null : delta / base.value * 100,
					label: older ? "24h" : "较上次"
				};
			})();
			const threshold = (limits !== null && metric.key in limits ? limits[metric.key] : metric.threshold) ?? void 0;
			const thresholdY = threshold === void 0 ? null : Math.min(156, Math.max(14, chart.yAt(threshold)));
			const tagY = thresholdY === null ? null : Math.min(159, Math.max(11, thresholdY));
			const overThreshold = threshold !== void 0 && latest !== null && latest.value > threshold;
			const readout = hover !== null && visible[hover] !== void 0 ? `${shortDate(visible[hover].ts)} · ${metric.format(visible[hover].value)}` : latest !== null ? `最新 ${metric.format(latest.value)}` : "暂无采样";
			const footer = /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				zoomed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					onClick: chart.resetZoom,
					children: "重置缩放"
				}),
				onOpenFailed !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					onClick: onOpenFailed,
					children: "查看失败边明细"
				}),
				/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					onClick: onClose,
					children: "关闭"
				})
			] });
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Dialog, {
				open: true,
				onClose,
				title: `${metric.label}趋势`,
				closeLabel: "关闭",
				description: `${days} 天窗口 · ${count} / ${chart.total} 个采样点 · 单位${metric.unit}`,
				footer,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-trend",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-trend-head",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
									className: "bc-trend-ranges",
									children: RANGES.map((range) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
										size: "sm",
										variant: days === range.days ? "outline" : "ghost",
										onClick: () => setDays(range.days),
										children: range.label
									}, range.days))
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									onClick: () => {
										setLimitOpen((open) => !open);
										setDraft(threshold === void 0 ? "" : String(threshold));
										setLimitError(null);
									},
									children: "阈值"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
									className: "bc-trend-readout",
									children: [
										change !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
											className: `bc-trend-delta${metric.badWhen === "up" && change.delta > 0 ? " bc-trend-delta-bad" : ""}`,
											title: change.label === "24h" ? "与 24 小时前的采样点比较" : "窗口里没有 24 小时前的点，与上一个采样点比较",
											children: [
												change.label,
												" ",
												change.delta > 0 ? "+" : "",
												metric.format(change.delta),
												change.percent === null ? "" : `（${change.percent > 0 ? "+" : ""}${change.percent.toFixed(1)}%）`
											]
										}),
										overThreshold && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
											className: "bc-trend-delta bc-trend-delta-bad",
											children: "超告警"
										}),
										readout
									]
								})
							]
						}),
						limitOpen && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
							className: "bc-trend-limit-row",
							children: [
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { children: "告警线" }),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
									type: "number",
									min: "0",
									className: "bc-trend-limit-input",
									value: draft,
									placeholder: metric.threshold === void 0 ? "留空 = 不画线" : String(metric.threshold),
									onChange: (event) => setDraft(event.target.value)
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									onClick: () => void saveLimit(false),
									children: "保存"
								}),
								/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
									size: "sm",
									variant: "ghost",
									onClick: () => void saveLimit(true),
									children: "清除"
								}),
								limitError !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
									className: "bc-index-warn",
									children: limitError
								})
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(TrendChart, {
							chart,
							metric,
							threshold,
							thresholdY,
							tagY,
							overThreshold
						})
					]
				})
			});
		}
		//#endregion
		//#region src/ui/UnitDetailDialog.tsx
		/**
		* 单元详情：把 `/units` 里这一条的所有字段摊开，排查问题不用再猜。
		*
		* 只读；动作仍走卡片上的按钮和 ⋯ 菜单。
		*/
		/**
		* 渲染单元详情对话框。
		* @param props - 单元快照、时间与回调
		* @returns 对话框元素（挂载即打开）
		*/
		function UnitDetailDialog({ unit, now, dependents, onClose }) {
			const uptime = unit.running ? formatUptime(unit.started_at, now) : null;
			const rows = [
				{
					label: "分组",
					value: unit.group
				},
				{
					label: "描述",
					value: unit.desc
				},
				{
					label: "脚本",
					value: unit.script,
					mono: true
				},
				{
					label: "启动参数",
					value: (unit.args ?? []).join(" ") || "（无）",
					mono: true
				},
				{
					label: "端口",
					value: typeof unit.port === "number" ? String(unit.port) : "（无，无端口服务）"
				},
				{
					label: "状态",
					value: unit.state
				},
				{
					label: "PID",
					value: typeof unit.pid === "number" ? String(unit.pid) : "—"
				},
				{
					label: "父进程",
					value: typeof unit.ppid === "number" ? String(unit.ppid) : "—"
				},
				{
					label: "托管方式",
					value: unit.child_of_manager ? "管理器子进程" : "外部进程"
				},
				{
					label: "随管理器启动",
					value: unit.enabled ? "是" : "否"
				},
				{
					label: "运行时长",
					value: uptime ?? "—"
				},
				{
					label: "健康",
					value: unit.health_error ?? (unit.running ? "正常" : "—")
				},
				{
					label: "退出码",
					value: typeof unit.last_exit_code === "number" ? String(unit.last_exit_code) : "—"
				},
				{
					label: "依赖",
					value: (unit.depends ?? []).join("、") || "（无）"
				},
				{
					label: "被依赖",
					value: dependents.join("、") || "（无）"
				}
			];
			const footer = /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
				size: "sm",
				variant: "ghost",
				onClick: onClose,
				children: "关闭"
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Dialog, {
				open: true,
				onClose,
				title: unit.name,
				closeLabel: "关闭",
				description: unit.desc,
				footer,
				children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dl", {
					className: "bc-detail-list",
					children: rows.map((row) => /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-detail-row",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("dt", {
							className: "bc-detail-label",
							children: row.label
						}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("dd", {
							className: row.mono === true ? "bc-detail-value bc-detail-mono" : "bc-detail-value",
							children: row.value
						})]
					}, row.label))
				})
			});
		}
		//#endregion
		//#region src/ui/GroupActionDialog.tsx
		/**
		* 分组动作确认框：批量停止 / 批量重启共用。
		* 先把会被影响的单元列清楚、说清后果，确认后才下发。
		*/
		/**
		* 渲染分组动作确认框。
		* @param props - 标题、单元名单与回调
		* @returns 对话框元素（挂载即打开）
		*/
		function GroupActionDialog({ title, description, names, note, confirmLabel, busyLabel, busy, onCancel, onConfirm }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(Dialog, {
				open: true,
				onClose: busy ? () => {} : onCancel,
				title,
				closeLabel: "关闭",
				description,
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					disabled: busy,
					onClick: onCancel,
					children: "取消"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "primary",
					disabled: busy,
					onClick: onConfirm,
					children: busy ? busyLabel : confirmLabel
				})] }),
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("ul", {
					className: "bc-stop-list",
					children: names.map((name) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("li", {
						className: "bc-stop-item",
						children: name
					}, name))
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-stop-note",
					children: note
				})]
			});
		}
		//#endregion
		//#region src/ui/ConfirmDialog.tsx
		/**
		* 通用确认框：不可撤销的动作（清空日志等）先讲清后果再执行。
		*/
		/**
		* 渲染确认框。
		* @param props - 文案与回调
		* @returns 对话框元素（挂载即打开）
		*/
		function ConfirmDialog({ title, description, note, confirmLabel, busyLabel = "处理中…", busy, onCancel, onConfirm }) {
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Dialog, {
				open: true,
				onClose: busy ? () => {} : onCancel,
				title,
				closeLabel: "关闭",
				description,
				footer: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "ghost",
					disabled: busy,
					onClick: onCancel,
					children: "取消"
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
					size: "sm",
					variant: "primary",
					disabled: busy,
					onClick: onConfirm,
					children: busy ? busyLabel : confirmLabel
				})] }),
				children: note !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-stop-note",
					children: note
				})
			});
		}
		//#endregion
		//#region src/ui/LogDock.tsx
		/**
		* 底部日志控制台：显示选中单元最近的日志。
		*
		* 作为页面底部的常驻面板，不覆盖卡片网格、不弹模态，切换单元只换内容。
		* 日志由页面静默轮询刷新：停在底部时自动跟随最新一行，向上翻看时保持不动。
		* 头部支持按关键词过滤（本地、大小写不敏感）与复制当前可见内容。
		*/
		/**
		* 渲染日志控制台。
		* @param props - 日志内容与回调
		* @returns 面板元素
		*/
		function LogDock({ name, text, loading, readAt, paused, lines, onRefresh, onTogglePause, onCycleLines, onClear, onClose }) {
			const body = (0, react.useRef)(null);
			const follow = (0, react.useRef)(true);
			const [filter, setFilter] = (0, react.useState)("");
			const [level, setLevel] = (0, react.useState)(loadPrefs().logLevel);
			(0, react.useEffect)(() => subscribePrefs((prefs) => setLevel(prefs.logLevel)), []);
			const [copied, setCopied] = (0, react.useState)(false);
			const allLines = (0, react.useMemo)(() => text.split("\n"), [text]);
			const shownLines = (0, react.useMemo)(() => {
				const needle = filter.trim().toLowerCase();
				const errorPattern = /error|错误|traceback|exception|critical|fatal|failed|失败/i;
				const warnPattern = /warn|警告/i;
				return allLines.filter((line) => {
					if (level !== "all") {
						const isError = errorPattern.test(line);
						if (level === "error" && !isError) return false;
						if (level === "warn" && !isError && !warnPattern.test(line)) return false;
					}
					return needle === "" || line.toLowerCase().includes(needle);
				});
			}, [
				allLines,
				filter,
				level
			]);
			const shown = shownLines.join("\n");
			const filtering = filter.trim() !== "" || level !== "all";
			(0, react.useLayoutEffect)(() => {
				follow.current = true;
				setFilter("");
				const element = body.current;
				if (element !== null) element.scrollTop = element.scrollHeight;
			}, [name]);
			(0, react.useLayoutEffect)(() => {
				const element = body.current;
				if (element !== null && follow.current) element.scrollTop = element.scrollHeight;
			}, [shown]);
			const handleScroll = () => {
				const element = body.current;
				if (element === null) return;
				follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 24;
			};
			const copy = async () => {
				try {
					await navigator.clipboard.writeText(shown);
					setCopied(true);
					window.setTimeout(() => setCopied(false), 1500);
				} catch {}
			};
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("section", {
				className: "bc-dock",
				"aria-label": `${name} 日志`,
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("header", {
					className: "bc-dock-head",
					children: [
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-dock-title",
							children: "日志"
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-dock-sub",
							children: name
						}),
						readAt !== "" && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "bc-dock-sub",
							children: [
								"· ",
								readAt,
								" 刷新"
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", { className: "bc-dock-spacer" }),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("input", {
							className: "bc-dock-filter",
							value: filter,
							placeholder: "过滤",
							"aria-label": "过滤日志",
							onChange: (event) => setFilter(event.target.value),
							onKeyDown: (event) => {
								if (event.key === "Escape") setFilter("");
							}
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
							className: "bc-dock-levels",
							role: "group",
							"aria-label": "日志级别",
							children: LOG_LEVELS.map(([key, label]) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)("button", {
								type: "button",
								className: "bc-dock-level",
								"data-active": level === key || void 0,
								onClick: () => {
									savePrefs({ logLevel: key });
									setLevel(key);
								},
								children: label
							}, key))
						}),
						filtering && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
							className: "bc-dock-match",
							children: [
								shownLines.length,
								" / ",
								allLines.length
							]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("button", {
							type: "button",
							className: "bc-dock-lines",
							onClick: onCycleLines,
							title: "切换读取行数",
							children: [lines, " 行"]
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
							label: paused ? "继续刷新" : "暂停刷新",
							icon: paused ? IconPlay : IconPause,
							active: paused,
							onClick: onTogglePause
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
							label: copied ? "已复制" : "复制日志",
							icon: copied ? IconCheck : IconCopy,
							onClick: () => void copy()
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
							label: "清空日志",
							icon: IconTrash,
							onClick: onClear
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
							label: "立即刷新",
							icon: IconRefresh,
							busy: loading,
							onClick: onRefresh
						}),
						/* @__PURE__ */ (0, react_jsx_runtime.jsx)(IconButton, {
							label: "收起日志",
							icon: IconChevronDown,
							onClick: onClose
						})
					]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("pre", {
					ref: body,
					className: "bc-dock-body",
					onScroll: handleScroll,
					children: loading && text === "" ? "读取中…" : filtering && shownLines.length === 0 ? "（没有匹配的行）" : shown
				})]
			});
		}
		//#endregion
		//#region src/ui/ConsoleDialogs.tsx
		/**
		* 渲染全部对话框与日志浮层。
		* @param props - 开关状态、数据与回调
		* @returns 对话框集合
		*/
		function ConsoleDialogs(props) {
			const { open, trend, detailUnit, stopGroup, restartGroup, stopUnit, units, dependentsByUnit, history, now, running, busy, actions, logDock, onClose, onCloseTrend, onCloseDetail, onCloseStopGroup, onCloseRestartGroup, onCloseStopUnit, onOpenFailed, onOpenUnit, onChanged, onShutdown, onClearLog } = props;
			const openLog = logDock.log;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
				open.backup && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(BackupDialog, {
					load: loadBackups,
					prune: pruneBackups,
					restore: restoreBackup,
					onChanged,
					onClose: () => onClose("backup")
				}),
				trend !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(TrendDialog, {
					metric: metricSpec(trend),
					points: history?.points ?? [],
					onOpenFailed: trend === "failure_edges" ? onOpenFailed : void 0,
					onClose: onCloseTrend
				}),
				open.failed && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(FailedEdgesDialog, {
					load: loadFailedEdges,
					onClose: () => onClose("failed")
				}),
				open.index && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(IndexHealthDialog, { onClose: () => onClose("index") }),
				open.autoRecover && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(AutoRecoverDialog, { onClose: () => onClose("autoRecover") }),
				open.checkup && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SystemCheckupDialog, { onClose: () => onClose("checkup") }),
				open.storage && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(StorageDialog, { onClose: () => onClose("storage") }),
				open.dependency && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(DependencyDialog, {
					units,
					onOpenUnit,
					onClose: () => onClose("dependency")
				}),
				open.cache && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(CacheDialog, {
					load: loadCaches,
					prune: pruneCaches,
					onClose: () => onClose("cache")
				}),
				stopGroup !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(GroupActionDialog, {
					title: `停止「${stopGroup.group}」`,
					description: `将停止 ${stopGroup.names.length} 个正在运行的单元，并写入抑制清单`,
					names: stopGroup.names,
					note: "停止后它们不会随管理器启动自动恢复，需要手动再点启动",
					confirmLabel: `停止 ${stopGroup.names.length} 个`,
					busyLabel: "停止中…",
					busy: busy === `stop-group:${stopGroup.group}`,
					onCancel: onCloseStopGroup,
					onConfirm: () => {
						actions.stopGroupNow(stopGroup.group, stopGroup.names).finally(onCloseStopGroup);
					}
				}),
				restartGroup !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(GroupActionDialog, {
					title: `重启「${restartGroup.group}」`,
					description: `将重启 ${restartGroup.names.length} 个正在运行的单元`,
					names: restartGroup.names,
					note: "重启会中断它们几秒到十几秒；期间依赖它们的调用可能失败",
					confirmLabel: `重启 ${restartGroup.names.length} 个`,
					busyLabel: "重启中…",
					busy: busy === `restart-group:${restartGroup.group}`,
					onCancel: onCloseRestartGroup,
					onConfirm: () => {
						actions.restartGroupNow(restartGroup.group, restartGroup.names).finally(onCloseRestartGroup);
					}
				}),
				openLog !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(LogDock, {
					name: openLog.name,
					text: openLog.text,
					loading: openLog.loading,
					readAt: openLog.at,
					paused: logDock.paused,
					lines: logDock.lines,
					onRefresh: () => void logDock.readLog(openLog.name),
					onTogglePause: () => logDock.setPaused(!logDock.paused),
					onCycleLines: logDock.cycleLines,
					onClear: onClearLog,
					onClose: logDock.closeLog
				}),
				detailUnit !== void 0 && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(UnitDetailDialog, {
					unit: detailUnit,
					now,
					dependents: dependentsByUnit[detailUnit.name] ?? [],
					onClose: onCloseDetail
				}),
				stopUnit !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConfirmDialog, {
					title: `停止「${stopUnit.name}」`,
					description: `${stopUnit.dependents.join("、")} 依赖它，停止后这些单元会失去后端`,
					note: "停止会写抑制清单并把持久意愿置为 False，不会随管理器启动自动恢复",
					confirmLabel: "停止",
					busyLabel: "停止中…",
					busy: busy === `${stopUnit.name}:stop`,
					onCancel: onCloseStopUnit,
					onConfirm: () => {
						actions.act(stopUnit.name, "stop");
						onCloseStopUnit();
					}
				}),
				open.shutdown && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConfirmDialog, {
					title: "关闭启动器",
					description: `将停止全部 ${running} 个正在运行的单元，并结束 brain_manager 进程`,
					note: "之后面板无法启停任何单元；需要时可用连接提示里的「启动管理器」重新拉起（或运行 start_manager.cmd）",
					confirmLabel: "关闭",
					busyLabel: "关闭中…",
					busy: busy === "manager-stop",
					onCancel: () => onClose("shutdown"),
					onConfirm: onShutdown
				}),
				open.clearLog && openLog !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConfirmDialog, {
					title: `清空「${openLog.name}」日志`,
					description: "把该单元的日志文件截断为空",
					note: "旧内容不可恢复；正在运行的服务会从空文件继续写入",
					confirmLabel: "清空",
					busyLabel: "清空中…",
					busy: logDock.clearing,
					onCancel: () => onClose("clearLog"),
					onConfirm: onClearLog
				})
			] });
		}
		//#endregion
		//#region src/ui/ConsoleNotices.tsx
		/** 连接失败与动作错误提示。 */
		/**
		* 渲染顶部提示条。
		* @param props - 连接错误、动作错误与回调
		* @returns 提示条（没有错误时返回空片段）
		*/
		function ConsoleNotices(props) {
			const { connectionError, apiBase, busy, actionError, onStartManager, onRetry, onDismissActionError } = props;
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [connectionError !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-notice",
				"data-kind": "connection",
				role: "status",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-notice-body",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: "bc-notice-title",
						children: [
							"无法连接 brain_manager（",
							apiBase,
							"）"
						]
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("span", {
						className: "bc-notice-text",
						children: [connectionError, "。面板是管理器的前端，管理器没跑时无法启停单元，可由宿主代为拉起"]
					})]
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
					className: "bc-notice-actions",
					children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "outline",
						disabled: busy !== null,
						onClick: onStartManager,
						children: busy === "manager" ? "启动中…" : "启动管理器"
					}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "ghost",
						onClick: onRetry,
						children: "重试"
					})]
				})]
			}), actionError !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-notice",
				"data-kind": "action",
				role: "status",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-notice-body",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)("span", {
						className: "bc-notice-text",
						children: actionError
					})
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-notice-actions",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsx)(Button, {
						size: "sm",
						variant: "ghost",
						onClick: onDismissActionError,
						children: "知道了"
					})
				})]
			})] });
		}
		//#endregion
		//#region src/ui/styles/base.ts
		/** 基础布局、标题行、连接与操作提示。 */
		const base = `.bc-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-bg-base);
  font-size: var(--dsh-content-font-size-secondary, 13px);
  line-height: 1.5;
}

.bc-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 20px 24px 28px;
}

.bc-inner {
  display: flex;
  flex-direction: column;
  gap: 20px;
  max-width: 1160px;
  margin: 0 auto;
}

/* ---- 标题行 ---- */
.bc-header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 10px;
}
.bc-logo {
  display: inline-flex;
  color: var(--dsw-alias-label-secondary);
}
.bc-title {
  margin: 0;
  font-size: calc(var(--dsh-content-font-size, 14px) + 2px);
  font-weight: 500;
  letter-spacing: -0.01em;
}
.bc-count {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 22px;
  padding: 0 9px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.bc-count-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--dsw-alias-state-idle-primary);
}
/* 点的填充色表示「全部运行」（成功色）；开启开机自启时，同一个点再套一圈成功色描边，
   两个状态叠在一个点上（双色）。悬停整颗胶囊给出自启说明。 */
.bc-count[data-tone='all'] .bc-count-dot {
  background: var(--dsw-alias-state-success-primary);
}
.bc-count[data-autostart='on'] .bc-count-dot {
  box-shadow: 0 0 0 1px var(--dsw-alias-bg-layer-1), 0 0 0 2.5px var(--dsw-alias-state-success-primary);
}
.bc-header-alert[data-tone='warn'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 10%, transparent);
  color: var(--dsw-alias-state-warning-primary, #e0b341);
}

.bc-header-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-left: auto;
}
.bc-updated {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}

/* ---- 连接 / 操作提示 ---- */
.bc-notice {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-inline-start: 3px solid var(--dsw-alias-state-error-primary);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.bc-notice[data-kind='action'] {
  border-inline-start-color: var(--dsw-alias-state-warn-primary);
}
.bc-notice-body {
  display: flex;
  flex: 1 1 auto;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.bc-notice-title {
  font-weight: 500;
}
.bc-notice-text {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-notice-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
}
`;
		//#endregion
		//#region src/ui/styles/panel.ts
		/** 概览指标与状态点。 */
		const panel = `/* ---- 概览指标 ---- */
.bc-kpis {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));
  gap: 10px;
}
.bc-kpis-secondary {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.bc-kpi.bc-kpi-secondary {
  flex: 1 1 220px;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  min-height: 0;
  padding: 6px 10px;
}
.bc-kpi.bc-kpi-secondary .bc-kpi-value {
  font-size: 13px;
  font-weight: 600;
}
.bc-kpi.bc-kpi-secondary .bc-kpi-hint {
  margin-left: auto;
}
.bc-kpi {
  display: flex;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.bc-kpi[data-tone='warn'] {
  border-color: transparent;
  background: var(--dsw-alias-state-warn-tertiary);
}
.bc-kpi-label {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-kpi-value {
  font-size: calc(var(--dsh-content-font-size, 14px) + 6px);
  font-weight: 500;
  line-height: 1.3;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-kpi-hint {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
/* 可点开的指标卡（失败边明细） */
.bc-kpi-action {
  cursor: pointer;
  font: inherit;
  text-align: left;
}
@media (hover: hover) {
  .bc-kpi-action:hover {
    border-color: var(--dsw-alias-border-l4);
  }
}
/* 顶部异常提示 chip：只有运行中但健康探测失败时出现 */
.bc-header-alert {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex: none;
  height: 22px;
  padding: 0 9px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 45%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 10%, transparent);
  color: var(--dsw-alias-state-error-primary, #e35d6a);
  font: inherit;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
@media (hover: hover) {
  .bc-header-alert:hover {
    background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 16%, transparent);
  }
}
.bc-header-alert:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}

/* 指标卡里的迷你趋势线 */
.bc-spark {
  display: block;
  margin-top: 3px;
  color: var(--dsw-alias-label-tertiary);
}
`;
		//#endregion
		//#region src/ui/styles/trend.ts
		/** 指标趋势对话框。 */
		const trend = `/* ---- 指标趋势对话框 ---- */
.bc-trend {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bc-trend-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}
.bc-trend-ranges {
  display: flex;
  align-items: center;
  gap: 2px;
}
.bc-trend-readout {
  margin-left: auto;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.bc-trend-chart {
  padding: 4px 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
  cursor: crosshair;
}
.bc-trend-chart svg {
  display: block;
}
.bc-trend-line {
  fill: none;
  stroke: var(--dsw-alias-brand-primary);
  stroke-width: 1.5;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.bc-trend-area {
  fill: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent);
  stroke: none;
}
.bc-backup-actions {
  display: flex;
  gap: 6px;
  margin-top: 4px;
}
.bc-backup-restore,
.bc-backup-cancel {
  padding: 1px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  cursor: pointer;
}
.bc-backup-restore:hover:not(:disabled),
.bc-backup-cancel:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
}
.bc-backup-restore-danger {
  border-color: var(--dsw-alias-state-error-primary, #e35d6a);
  color: var(--dsw-alias-state-error-primary, #e35d6a);
}
.bc-backup-restore:disabled,
.bc-backup-cancel:disabled {
  opacity: 0.45;
  cursor: default;
}
.bc-badge-auto {
  margin-left: 8px;
  padding: 0 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 10.5px;
}

.bc-checkup-tag-btn {
  cursor: pointer;
  font: inherit;
  background: transparent;
}
.bc-checkup-tag-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.bc-checkup-index {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}
.bc-checkup-usage {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 8px;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-checkup-usage-row {
  display: flex;
  flex-direction: column;
  gap: 1px;
  font-size: 11px;
}
.bc-checkup-use-file {
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--ds-font-family-code, monospace);
}
.bc-checkup-usage-row code {
  color: var(--dsw-alias-label-secondary);
  font-family: var(--ds-font-family-code, monospace);
  white-space: pre-wrap;
  word-break: break-all;
}

.bc-checkup-delta {
  margin: 2px 0 8px;
  padding: 6px 8px;
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.05));
  font-size: 11.5px;
  line-height: 1.6;
  color: var(--dsw-alias-label-secondary);
}
.bc-checkup-bloat {
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.bc-checkup-bloat:last-child {
  border-bottom: 0;
}
.bc-checkup-row-btn {
  width: 100%;
  border: none;
  background: transparent;
  cursor: pointer;
  color: inherit;
  text-align: left;
}
.bc-checkup-row-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
}
.bc-checkup-columns {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 4px 0 8px;
}
.bc-checkup-tag-type {
  margin-left: 5px;
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--ds-font-family-code, monospace);
}
.bc-checkup-trend {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin: 8px 0 4px;
  padding: 6px 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-checkup-trend-row {
  display: grid;
  grid-template-columns: 72px 1fr 56px 36px;
  align-items: center;
  gap: 8px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.bc-checkup-trend-range {
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
  text-align: right;
}
.bc-checkup-history-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 4px;
}
.bc-checkup-trend-row > strong {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.bc-checkup-spark {
  color: var(--dsw-alias-label-tertiary);
  height: 18px;
}

.bc-checkup-history {
  margin-top: 10px;
}
.bc-checkup-history > summary {
  cursor: pointer;
  list-style: none;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
  user-select: none;
}
.bc-checkup-history > summary::-webkit-details-marker {
  display: none;
}
.bc-checkup-history > summary::before {
  content: '▸';
  margin-right: 6px;
  display: inline-block;
  transition: transform 0.12s ease;
}
.bc-checkup-history[open] > summary::before {
  transform: rotate(90deg);
}
.bc-checkup-history-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-top: 4px;
}
.bc-checkup-history-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 2px 0;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}
.bc-checkup-history-at {
  min-width: 118px;
  color: var(--dsw-alias-label-tertiary);
}

.bc-header-alert[data-tone='bad'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 45%, transparent);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 10%, transparent);
  color: var(--dsw-alias-state-error-primary, #e35d6a);
}

.bc-settings-wide {
  flex: 1 1 260px;
}
.bc-settings-input-wide {
  flex: 1;
  min-width: 180px;
  padding: 3px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-family: var(--ds-font-family-code, monospace);
}
.bc-settings-derived {
  display: flex;
  flex-direction: column;
  gap: 3px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-settings-derived-row {
  display: flex;
  gap: 8px;
}
.bc-settings-derived-row > span {
  min-width: 72px;
}
.bc-settings-derived-row > code {
  color: var(--dsw-alias-label-secondary);
  font-family: var(--ds-font-family-code, monospace);
  word-break: break-all;
}
`;
		//#endregion
		//#region src/ui/styles/graph.ts
		/** 神经全景图与图谱侧栏。 */
		const graph = `.bc-graph {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bc-graph-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.bc-graph-head-actions {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.bc-graph-head h2 {
  margin: 0;
  font-size: 16px;
}
.bc-graph-stats {
  margin: 2px 0 0;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-graph-toolbar {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.bc-graph-toolbar-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.bc-graph-control {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-control input[type='range'] {
  width: 108px;
}
.bc-graph-zoom {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
}
.bc-graph-hint {
  position: absolute;
  right: 10px;
  bottom: 10px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  pointer-events: none;
}
.bc-graph-toolbar label {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.bc-graph-select {
  background: transparent;
  color: var(--dsw-alias-label-primary);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  padding: 2px 6px;
  font-size: 11px;
}
.bc-graph-value {
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-filter-menu {
  position: relative;
}
.bc-graph-filter-menu > summary {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  list-style: none;
}
.bc-graph-filter-menu > summary::-webkit-details-marker {
  display: none;
}
.bc-graph-filter-panel {
  position: absolute;
  z-index: 6;
  top: 24px;
  left: 0;
  min-width: 220px;
  max-height: 260px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
}
.bc-graph-filter-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bc-graph-network-filter {
  position: relative;
}
.bc-graph-network-filter > summary {
  list-style: none;
  cursor: pointer;
}
.bc-graph-network-filter > summary::-webkit-details-marker {
  display: none;
}
.bc-graph-network-list {
  position: absolute;
  z-index: 5;
  top: 24px;
  left: 0;
  min-width: 200px;
  max-height: 220px;
  overflow-y: auto;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
}
.bc-graph-filters {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: 11px;
}
.bc-graph-filter-label {
  color: var(--dsw-alias-label-tertiary);
  margin-left: 4px;
}
.bc-graph-chip {
  appearance: none;
  border: 1px solid var(--dsw-alias-border-l2);
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  border-radius: 999px;
  padding: 2px 8px;
  font-size: 11px;
  cursor: pointer;
}
.bc-graph-chip[data-active='true'] {
  border-color: var(--dsw-alias-brand-primary);
  color: var(--dsw-alias-brand-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.bc-graph-body {
  display: flex;
  gap: 10px;
  min-height: 420px;
  flex: 1;
}
.bc-graph-canvas-wrap {
  position: relative;
  flex: 1;
  min-width: 0;
  height: clamp(420px, 58vh, 720px);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.02));
}
.bc-graph-canvas {
  position: absolute;
  inset: 0;
  display: block;
  width: 100%;
  height: 100%;
  cursor: grab;
  touch-action: none;
}
.bc-graph-canvas:active {
  cursor: grabbing;
}
.bc-graph-expanding {
  position: absolute;
  left: 10px;
  bottom: 10px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  background: var(--dsw-alias-bg-overlay, rgba(0, 0, 0, 0.4));
  padding: 2px 8px;
  border-radius: 4px;
}
.bc-graph-side {
  width: 196px;
  flex: 0 0 196px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 2px;
}
.bc-graph-side h3 {
  margin: 0;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  font-weight: 600;
}
.bc-graph-node-list {
  display: flex;
  flex-direction: column;
  gap: 1px;
  max-height: 320px;
  overflow-y: auto;
  padding: 4px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.02));
}
.bc-graph-node-btn {
  display: flex;
  justify-content: space-between;
  gap: 6px;
  width: 100%;
  text-align: left;
  border: none;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  padding: 3px 4px;
  border-radius: 4px;
  cursor: pointer;
}
.bc-graph-node-btn:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-graph-node-degree {
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-graph-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--dsw-alias-border-l2);
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.bc-graph-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  display: inline-block;
}
.bc-graph-empty {
  padding: 24px;
  text-align: center;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
  border: 1px dashed var(--dsw-alias-border-l2);
  border-radius: 8px;
}
@media (max-width: 780px) {
  .bc-graph-body { flex-direction: column; }
  .bc-graph-side { width: auto; flex-basis: auto; }
}

.bc-graph-search {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.bc-graph-search-input {
  background: transparent;
  color: var(--dsw-alias-label-primary);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  padding: 3px 8px 3px 26px;
  font-size: 11px;
  width: 220px;
}
.bc-graph-search-icon {
  position: absolute;
  left: 8px;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  color: var(--dsw-alias-label-tertiary);
  pointer-events: none;
}
.bc-graph-search-results {
  position: absolute;
  top: 26px;
  left: 0;
  z-index: 5;
  min-width: 240px;
  max-height: 220px;
  overflow-y: auto;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  padding: 4px;
  display: flex;
  flex-direction: column;
}
.bc-graph-search-item {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  background: transparent;
  border: none;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  padding: 4px 6px;
  border-radius: 4px;
  text-align: left;
  cursor: pointer;
}
.bc-graph-search-item:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-graph-search-empty {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  padding: 4px 6px;
}
.bc-graph-selected {
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  background: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.02));
}
.bc-graph-selected-title {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-selected-id {
  font-size: 11px;
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code, monospace);
  overflow-wrap: anywhere;
}
.bc-graph-selected-meta {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-graph-selected-actions {
  display: flex;
  gap: 4px;
}
.bc-graph-tooltip {
  position: absolute;
  z-index: 6;
  pointer-events: none;
  background: var(--dsw-alias-bg-layer-2, #1b1b20);
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 4px;
  padding: 2px 6px;
  font-size: 11px;
  color: var(--dsw-alias-label-primary);
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.bc-settings-collapse {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.bc-settings-collapse h3 {
  margin: 0;
}
.bc-settings-caret {
  display: inline-block;
  font-size: 10px;
  color: var(--dsw-alias-label-tertiary);
  transition: transform 0.15s ease;
}
.bc-settings-caret[data-collapsed='true'] {
  transform: rotate(-90deg);
}`;
		//#endregion
		//#region src/ui/styles/settings.ts
		/** 设置页。 */
		const settings = `.bc-settings {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 4px 0 16px;
}
.bc-settings-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}
.bc-settings-head h2 {
  margin: 0 0 4px;
  font-size: 16px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.bc-settings-head p,
.bc-settings-group p {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--dsw-alias-label-tertiary);
}
.bc-settings-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-settings-group h3 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.bc-settings-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-settings-row label {
  display: inline-flex;
  align-items: center;
  gap: 5px;
}
.bc-settings-input {
  width: 64px;
  padding: 3px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.bc-settings-notice {
  padding: 6px 10px;
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-success-primary, #3fb950) 12%, transparent);
  color: var(--dsw-alias-state-success-primary, #3fb950);
  font-size: 12px;
}

.bc-section-collapse {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
  font-size: 11px;
}
.bc-section-collapse:hover {
  background: var(--dsw-alias-interactive-bg-hover);
  color: var(--dsw-alias-label-primary);
}
.bc-section-collapse > span {
  display: inline-block;
  transition: transform 0.12s ease;
}
.bc-section-collapse > span[data-collapsed] {
  transform: rotate(-90deg);
}
.bc-dock-levels {
  display: inline-flex;
  gap: 2px;
}
.bc-dock-level {
  padding: 1px 7px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 999px;
  background: transparent;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  cursor: pointer;
}
.bc-dock-level[data-active] {
  border-color: var(--dsw-alias-label-secondary);
  color: var(--dsw-alias-label-primary);
}
.bc-settings-order {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.bc-settings-order-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.bc-settings-order-name {
  flex: 1;
  color: var(--dsw-alias-label-primary);
}

.bc-dep-zoom {
  display: flex;
  align-items: center;
  gap: 6px;
}
.bc-dep-zoom-value {
  min-width: 42px;
  text-align: center;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-dep-edge-hit {
  fill: none;
  stroke: transparent;
  stroke-width: 10;
  pointer-events: stroke;
  cursor: pointer;
}
.bc-dep-edge[data-active='true'] {
  stroke: var(--dsw-alias-label-primary);
  stroke-width: 2;
}
.bc-dep-edge[data-active='true'] + .bc-dep-edge-hit {
  stroke: transparent;
}
.bc-dep-node[data-active='true'] rect {
  stroke: var(--dsw-alias-label-primary);
  stroke-width: 1.6;
}
.bc-dep-row[data-active='true'] {
  background: var(--dsw-alias-interactive-bg-hover);
  border-radius: 4px;
}

.bc-dependency {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bc-dep-graph {
  display: block;
  min-height: 120px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-dep-group {
  font-size: 11px;
  fill: var(--dsw-alias-label-tertiary);
}
.bc-dep-edge {
  fill: none;
  stroke: var(--dsw-alias-border-l2);
  stroke-width: 1.2;
}
.bc-dep-node {
  cursor: pointer;
  color: var(--dsw-alias-label-primary);
}
.bc-dep-node rect {
  fill: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.08));
  stroke: var(--dsw-alias-border-l2);
}
.bc-dep-node[data-running='true'] rect {
  stroke: var(--dsw-alias-state-success-primary, #3fb950);
}
.bc-dep-node:hover rect {
  fill: var(--dsw-alias-interactive-bg-hover);
}
.bc-dep-node text {
  font-size: 11px;
  fill: var(--dsw-alias-label-primary);
}
.bc-dep-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 180px;
  overflow-y: auto;
}
.bc-dep-row {
  display: flex;
  align-items: baseline;
  gap: 6px;
  font-size: 11px;
  color: var(--dsw-alias-label-secondary);
}
.bc-dep-from {
  font-family: var(--ds-font-family-code, monospace);
}
.bc-dep-to {
  font-family: var(--ds-font-family-code, monospace);
  color: var(--dsw-alias-label-primary);
}
.bc-dep-arrow {
  color: var(--dsw-alias-label-tertiary);
}
.bc-dep-note {
  color: var(--dsw-alias-label-tertiary);
}

.bc-storage {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.bc-storage-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 10px 16px;
  padding: 8px 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-storage-total {
  display: flex;
  flex-direction: column;
  gap: 1px;
}
.bc-storage-total > span {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-storage-total > strong {
  font-size: 15px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.bc-storage-time {
  margin-left: auto;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-storage-row {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.bc-storage-head {
  display: grid;
  grid-template-columns: 1fr auto 44px;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
}
.bc-storage-label {
  color: var(--dsw-alias-label-primary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bc-storage-head > strong {
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-primary);
}
.bc-storage-share {
  text-align: right;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-storage-bar {
  height: 5px;
  border-radius: 3px;
  background: var(--dsw-alias-border-l1);
  overflow: hidden;
}
.bc-storage-fill {
  height: 100%;
  border-radius: 3px;
  background: var(--dsw-alias-label-secondary);
}
.bc-storage-meta {
  display: flex;
  gap: 10px;
  font-size: 10.5px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-storage-hint {
  margin-top: 4px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}

.bc-checkup-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(76px, 1fr));
  gap: 8px;
  margin-bottom: 10px;
}
.bc-checkup-cell {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-checkup-cell > span {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-checkup-cell > strong {
  font-size: 15px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}
.bc-checkup-cell[data-tone='bad'] > strong {
  color: var(--dsw-alias-state-error-primary, #e35d6a);
}
.bc-checkup-cell[data-tone='warn'] > strong {
  color: var(--dsw-alias-state-warning-primary, #e0b341);
}
.bc-checkup-section {
  margin: 8px 0;
}
.bc-checkup-section h4 {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.bc-checkup-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.bc-checkup-tag {
  padding: 1px 7px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  font-size: 11px;
  font-family: var(--ds-font-family-code, monospace);
  color: var(--dsw-alias-label-secondary);
}
.bc-checkup-tag[data-tone='bad'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 45%, transparent);
  color: var(--dsw-alias-state-error-primary, #e35d6a);
}
.bc-checkup-tag[data-tone='warn'] {
  border-color: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 45%, transparent);
  color: var(--dsw-alias-state-warning-primary, #e0b341);
}
.bc-checkup-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.bc-checkup-row {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  padding: 3px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
  font-variant-numeric: tabular-nums;
}

.bc-auto-bundle-missing {
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
  text-decoration: line-through;
}

.bc-auto-summary {
  margin-bottom: 8px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-auto-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.bc-auto-row {
  padding: 7px 4px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.bc-auto-main {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12px;
}
.bc-auto-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary, #3fb950);
}
.bc-auto-row[data-ok='false'] .bc-auto-dot {
  background: var(--dsw-alias-state-error-primary, #e35d6a);
}
.bc-auto-unit {
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
  font-family: var(--ds-font-family-code, monospace);
}
.bc-auto-attempt,
.bc-auto-ok,
.bc-auto-time {
  color: var(--dsw-alias-label-tertiary);
}
.bc-auto-time {
  margin-left: auto;
  font-variant-numeric: tabular-nums;
}
.bc-auto-sub,
.bc-auto-bundle {
  margin-left: 15px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-auto-bundle {
  margin-top: 2px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--ds-font-family-code, monospace);
}
.bc-auto-bundle-link {
  color: var(--dsw-alias-label-secondary);
  text-decoration: underline dotted;
  text-underline-offset: 2px;
}
.bc-auto-bundle-link:hover {
  color: var(--dsw-alias-label-primary);
}

.bc-trend-limit-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 8px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-trend-limit-input {
  width: 96px;
  padding: 2px 6px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
}

.bc-trend-chart {
  position: relative;
}
.bc-trend-threshold {
  stroke: var(--dsw-alias-state-warning-primary, #e0b341);
  stroke-width: 1.2;
  stroke-dasharray: 5 4;
  opacity: 0.8;
}
.bc-trend-threshold-tag {
  position: absolute;
  right: 8px;
  transform: translateY(-50%);
  padding: 1px 7px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 45%, transparent);
  border-radius: 9px;
  background: color-mix(in srgb, var(--dsw-alias-bg-layer-1, #1d1d22) 88%, transparent);
  color: var(--dsw-alias-state-warning-primary, #e0b341);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  line-height: 16px;
  pointer-events: none;
  backdrop-filter: blur(2px);
}
.bc-trend-threshold-tag-over {
  color: var(--dsw-alias-label-primary, #f9fafb);
  border-color: var(--dsw-alias-state-error-primary, #e35d6a);
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 22%, var(--dsw-alias-bg-layer-1, #1d1d22));
}
.bc-trend-delta {
  margin-right: 8px;
  font-variant-numeric: tabular-nums;
  color: var(--dsw-alias-label-secondary);
}
.bc-trend-delta-bad {
  color: var(--dsw-alias-state-error-primary, #e35d6a);
  font-weight: 600;
}

.bc-trend-marker {
  position: absolute;
  box-sizing: border-box;
  width: 9px;
  height: 9px;
  margin: -4.5px 0 0 -4.5px;
  border: 1.5px solid var(--dsw-alias-label-primary, #f9fafb);
  border-radius: 50%;
  background: var(--dsw-alias-bg-layer-1, #1d1d22);
  box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--dsw-alias-label-primary, #f9fafb) 12%, transparent);
  pointer-events: none;
}
.bc-trend-guide {
  stroke: var(--dsw-alias-border-l4);
  stroke-width: 1;
}
.bc-trend-dot {
  fill: var(--dsw-alias-brand-primary);
}
.bc-trend-axis {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.bc-trend-empty {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-trend-hint {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
}
`;
		//#endregion
		//#region src/ui/styles/cards.ts
		/** 服务分组与单元卡片。 */
		const cards = `/* ---- 分组与卡片 ---- */
.bc-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.bc-section-head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.bc-section-name {
  color: var(--dsw-alias-label-secondary);
  font-weight: 500;
}
.bc-section-count {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.bc-section-warn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 20px;
  padding: 0 8px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 45%, transparent);
  border-radius: 999px;
  background: color-mix(in srgb, var(--dsw-alias-state-error-primary, #e35d6a) 10%, transparent);
  color: var(--dsw-alias-state-error-primary, #e35d6a);
  font-size: 11.5px;
  font-variant-numeric: tabular-nums;
}
.bc-status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: currentColor;
  flex: none;
}
.bc-rule {
  flex: 1 1 auto;
  height: 1px;
  background: var(--dsw-alias-border-l1);
}
.bc-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 10px;
}
.bc-card {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
  padding: 11px 13px 12px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  background: var(--dsw-alias-bg-layer-1);
}
.bc-card-top {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
}
.bc-name {
  min-width: 0;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-port {
  flex: none;
  padding: 0 6px;
  border-radius: var(--dsw-radius-xs);
  background: var(--dsw-alias-interactive-bg-hover-solid);
  color: var(--dsw-alias-label-tertiary);
  font-family: var(--ds-font-family-code, monospace);
  font-size: 12px;
  line-height: 18px;
  font-variant-numeric: tabular-nums;
}
.bc-spacer {
  flex: 1 1 auto;
}
.bc-desc {
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  white-space: nowrap;
  overflow: hidden;
}
.bc-meta-state {
  color: var(--dsw-alias-label-secondary);
}
.bc-meta-state[data-abnormal='true'] {
  color: var(--dsw-alias-state-error-primary);
}
.bc-meta-detail {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bc-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
}
/* 图标按钮：28×28 方形，16px 图标居中；忙碌时保持可见（禁用态默认变淡） */
.bc-icon-btn {
  padding: 0;
  width: 28px;
}
.bc-icon-btn[aria-busy='true']:disabled {
  opacity: 1;
  cursor: progress;
}
/* 开关型图标按钮的按下态（例如该单元的日志面板正开着） */
.bc-icon-btn[aria-pressed='true'] {
  background: var(--dsw-alias-button-ghost-active-fill);
}
/* 破坏性动作平时与普通图标同色，悬停才转成错误色，避免一排红块压过内容 */
.bc-danger {
  color: var(--dsw-alias-label-secondary);
}
@media (hover: hover) {
  .bc-danger:hover:not(:disabled) {
    color: var(--dsw-alias-state-error-primary);
    background: var(--dsw-alias-interactive-bg-hover-danger);
  }
}
.bc-danger:focus-visible:not(:disabled) {
  color: var(--dsw-alias-state-error-primary);
}
`;
		//#endregion
		//#region src/ui/styles/dialogs.ts
		/** 备份/缓存/失败边/单元详情/分组停止/空态。 */
		const dialogs = `/* ---- 备份清理对话框 ---- */
.bc-backup-keep {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.bc-stepper {
  display: inline-flex;
  align-items: center;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-xs);
  overflow: hidden;
}
.bc-stepper-btn {
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.bc-stepper-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover-solid);
  color: var(--dsw-alias-label-primary);
}
.bc-stepper-btn:disabled {
  opacity: 0.4;
  cursor: default;
}
.bc-stepper-value {
  min-width: 28px;
  text-align: center;
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}
.bc-backup-list {
  display: flex;
  flex-direction: column;
  max-height: 280px;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  --dsh-scrollbar-thumb: var(--dsw-alias-border-l2);
}
.bc-backup-row {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 7px 10px;
  font-size: 12px;
}
.bc-backup-row + .bc-backup-row {
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.bc-backup-row[data-doomed='true'] {
  background: var(--dsw-alias-state-error-tertiary);
}
.bc-backup-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.bc-backup-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--ds-font-family-code, monospace);
}
.bc-backup-sub {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.bc-backup-tag {
  flex: none;
  min-width: 44px;
  text-align: right;
  color: var(--dsw-alias-label-tertiary);
}
.bc-backup-row[data-doomed='true'] .bc-backup-tag {
  color: var(--dsw-alias-state-error-primary);
}
.bc-backup-empty {
  padding: 32px 0;
  text-align: center;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-backup-error {
  margin-bottom: 8px;
  padding: 8px 10px;
  border-inline-start: 3px solid var(--dsw-alias-state-error-primary);
  border-radius: var(--dsw-radius-xs);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-secondary);
  font-size: 12px;
}
.bc-backup-done {
  margin-top: 8px;
  color: var(--dsw-alias-state-success-primary);
  font-size: 12px;
}

/* ---- 缓存清理对话框 ---- */
.bc-cache-list {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  overflow: auto;
  max-height: 300px;
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
}
.bc-cache-row {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 7px 10px;
  font-size: 12px;
}
.bc-cache-row + .bc-cache-row {
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.bc-cache-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  cursor: pointer;
}
.bc-cache-row[data-risk='protected'] .bc-cache-main {
  cursor: default;
}
.bc-cache-check {
  flex: none;
  width: 15px;
  height: 15px;
  margin: 0;
  accent-color: var(--dsw-alias-brand-primary);
  cursor: inherit;
}
.bc-cache-lock {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 15px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-cache-label {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.bc-cache-size {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}
.bc-cache-tag {
  flex: none;
  min-width: 48px;
  text-align: right;
  color: var(--dsw-alias-label-tertiary);
}
.bc-cache-row[data-risk='confirm'] .bc-cache-tag {
  color: var(--dsw-alias-state-warn-primary);
}
.bc-cache-note {
  padding-left: 23px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
}
.bc-cache-section {
  margin: 10px 0 6px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-cache-dir {
  margin-top: 8px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  word-break: break-all;
}
.bc-cache-dir code {
  font-family: var(--ds-font-family-code, monospace);
}
.bc-cache-failed {
  color: var(--dsw-alias-state-warn-primary);
}

/* ---- 失败边明细 ---- */
.bc-failed-list {
  display: flex;
  flex-direction: column;
  max-height: 320px;
  margin: 0;
  padding: 0;
  overflow: auto;
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
}
.bc-failed-row {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 7px 10px;
  font-size: 12px;
}
.bc-failed-row + .bc-failed-row {
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.bc-failed-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.bc-failed-name {
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--ds-font-family-code, monospace);
}
.bc-failed-count {
  flex: none;
  color: var(--dsw-alias-state-error-primary);
  font-variant-numeric: tabular-nums;
}
.bc-failed-sub {
  color: var(--dsw-alias-label-tertiary);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
}
.bc-failed-more {
  margin-top: 8px;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}

/* ---- 单元详情 ---- */
.bc-detail-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
}
.bc-detail-row {
  display: grid;
  grid-template-columns: 88px minmax(0, 1fr);
  gap: 10px;
  padding: 4px 0;
  font-size: 12px;
}
.bc-detail-row + .bc-detail-row {
  border-top: 1px solid var(--dsw-alias-border-l1);
}
.bc-detail-label {
  color: var(--dsw-alias-label-tertiary);
}
.bc-detail-value {
  margin: 0;
  min-width: 0;
  color: var(--dsw-alias-label-primary);
  overflow-wrap: anywhere;
}
.bc-detail-mono {
  font-family: var(--ds-font-family-code, monospace);
  font-size: 11px;
}

/* ---- 分组停止确认 ---- */
.bc-stop-list {
  display: flex;
  flex-direction: column;
  gap: 3px;
  margin: 0 0 10px;
  padding: 9px 12px;
  list-style: none;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
}
.bc-stop-item {
  font-family: var(--ds-font-family-code, monospace);
  font-size: 12px;
  color: var(--dsw-alias-label-primary);
}
.bc-stop-note {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}

/* ---- 空态 / 载入态 ---- */
.bc-loading,
.bc-empty {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 56px 0;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
`;
		//#endregion
		//#region src/ui/styles/log.ts
		/** 底部日志控制台。 */
		const log = `/* ---- 底部日志控制台 ---- */
.bc-dock {
  display: flex;
  flex: none;
  flex-direction: column;
  width: calc(100% - 48px);
  max-width: 1160px;
  margin: 0 auto 16px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-md);
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-1);
}
.bc-dock-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px 6px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.bc-dock-title {
  font-weight: 500;
}
.bc-dock-sub {
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
}
.bc-dock-spacer {
  flex: 1 1 auto;
}
.bc-dock-filter {
  width: 150px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: var(--dsw-radius-xs);
  background: var(--dsw-alias-bg-layer-1);
  color: var(--dsw-alias-label-primary);
  font-family: inherit;
  font-size: 12px;
}
.bc-dock-filter::placeholder {
  color: var(--dsw-alias-label-tertiary);
}
.bc-dock-filter:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.bc-dock-match {
  flex: none;
  color: var(--dsw-alias-label-tertiary);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
.bc-dock-lines {
  flex: none;
  height: 24px;
  padding: 0 6px;
  border: 1px solid transparent;
  border-radius: var(--dsw-radius-xs);
  background: none;
  color: var(--dsw-alias-label-secondary);
  font: inherit;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
@media (hover: hover) {
  .bc-dock-lines:hover {
    border-color: var(--dsw-alias-border-l3);
    color: var(--dsw-alias-label-primary);
  }
}
.bc-dock-lines:focus-visible {
  outline: var(--dsw-focus-ring-width) solid var(--dsw-focus-ring-color, var(--dsw-alias-state-business-primary));
  outline-offset: 1px;
}
.bc-dock-body {
  height: 200px;
  margin: 0;
  padding: 10px 12px;
  overflow: auto;
  background: var(--dsw-static-neutral-bluish-1000);
  color: var(--dsw-static-neutral-bluish-100);
  font-family: var(--ds-font-family-code, monospace);
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  word-break: break-word;
  --dsh-scrollbar-thumb: var(--dsw-static-neutral-bluish-750);
  --dsh-scrollbar-thumb-hover: var(--dsw-static-neutral-bluish-600);
}
`;
		//#endregion
		//#region src/ui/styles/responsive.ts
		/** 窄窗口与响应式规则。 */
		const responsive = `/* ---- 窄窗口 ---- */
@media (max-width: 900px) {
  .bc-header {
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .bc-header-actions {
    margin-left: auto;
  }
  .bc-kpis {
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  }
  .bc-kpi {
    padding: 8px 10px;
  }
  .bc-graph-toolbar-row {
    gap: 8px;
  }
  .bc-graph-search-input {
    width: 170px;
  }
  .bc-graph-side {
    display: none;
  }
  .bc-graph-head-actions > button[aria-label='收起详情'],
  .bc-graph-head-actions > button[aria-label='展开详情'] {
    display: none;
  }
}
@media (max-width: 760px) {
  .bc-graph-hint {
    display: none;
  }
  .bc-header-alert {
    font-size: 11px;
  }
}
@media (max-width: 600px) {
  .bc-kpis {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }
  .bc-kpi.bc-kpi-secondary {
    flex: 1 1 100%;
  }
  .bc-grid {
    grid-template-columns: 1fr;
  }
  .bc-header {
    gap: 4px 8px;
  }
  .bc-title {
    font-size: 15px;
  }
  .bc-header-alert {
    padding-inline: 6px;
  }
  .bc-graph-head {
    flex-direction: column;
    align-items: flex-start;
  }
  .bc-graph-search {
    flex: 1 1 100%;
  }
  .bc-graph-search-input {
    width: 100%;
  }
  .bc-graph-toolbar-row {
    gap: 6px;
  }
  .bc-settings-wide {
    width: 100%;
  }
  .bc-settings-input-wide {
    width: 100%;
    min-width: 0;
  }
  .bc-tabs {
    overflow-x: auto;
  }
  .bc-tab {
    flex: 0 0 auto;
    white-space: nowrap;
  }
}
@media (max-width: 720px) {
  .bc-scroll {
    padding: 14px 14px 20px;
  }
  .bc-inner {
    gap: 16px;
  }
  .bc-header-actions {
    width: 100%;
    margin-left: 0;
  }
  .bc-updated {
    margin-right: auto;
  }
  .bc-dock-filter {
    width: 110px;
  }
  .bc-dock {
    width: calc(100% - 28px);
    margin-bottom: 12px;
  }
  .bc-dock-body {
    height: 160px;
  }
  /* 窄屏：卡片操作按钮换到第二行，单元名拿到整行宽度，不再截成 brain_se… */
  .bc-card-top {
    flex-wrap: wrap;
    row-gap: 6px;
  }
  .bc-card-top .bc-spacer {
    flex: 1 1 100%;
    height: 0;
  }
  .bc-actions {
    margin-left: auto;
  }
}
.bc-embed-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 4px;
}
.bc-embed-job {
  margin-top: 12px;
  padding: 10px;
  border: 1px solid var(--dsw-alias-border-l1);
  border-radius: 8px;
  background: var(--dsw-alias-bg-layer-1, rgba(128, 128, 128, 0.04));
}
.bc-embed-job-head {
  display: flex;
  align-items: baseline;
  gap: 10px;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-embed-job-head strong {
  color: var(--dsw-alias-label-primary);
  font-weight: 600;
}
.bc-embed-job-head > span {
  flex: 1 1 auto;
  font-variant-numeric: tabular-nums;
}
.bc-embed-current {
  margin-top: 4px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--ds-font-family-code, monospace);
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-embed-failures {
  margin-top: 8px;
  font-size: 11px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-embed-failures summary {
  cursor: pointer;
}
.bc-embed-failures ul {
  margin: 6px 0 0;
  padding-left: 16px;
  max-height: 120px;
  overflow: auto;
}
.bc-embed-failures code {
  font-size: 11px;
}

.bc-failed-ignore {
  flex: none;
  padding: 1px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 8px;
  background: transparent;
  color: var(--dsw-alias-label-secondary);
  font-size: 11px;
  cursor: pointer;
}
.bc-failed-ignore:hover:not(:disabled) {
  color: var(--dsw-alias-label-primary);
  border-color: var(--dsw-alias-border-l2);
}
.bc-failed-ignore:disabled {
  opacity: 0.45;
  cursor: default;
}

/* 统一对话框容器：dialog 限高到视口可用区，内容区自己滚动，头/脚固定。 */
.bc-dialog-capped {
  max-height: 100%;
}
.bc-dialog-content {
  min-height: 0;
  max-height: 100%;
}
.bc-dialog-scroll {
  max-height: min(68vh, 720px);
  overflow-y: auto;
  overscroll-behavior: contain;
  padding-right: 2px;
}

/* 索引对话框的分区标签：概览 / 分块 / 定时任务 / 手动补嵌 */
.bc-tabs {
  display: flex;
  gap: 2px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
  margin-bottom: 10px;
}
.bc-tab {
  position: relative;
  border: none;
  background: transparent;
  padding: 6px 10px;
  border-radius: 6px 6px 0 0;
  font-size: 12px;
  color: var(--dsw-alias-label-tertiary);
  cursor: pointer;
}
.bc-tab:hover {
  color: var(--dsw-alias-label-primary);
  background: var(--dsw-alias-interactive-bg-hover);
}
.bc-tab[data-active] {
  color: var(--dsw-alias-label-primary);
  font-weight: 500;
  box-shadow: inset 0 -2px 0 var(--dsw-alias-label-primary);
}
.bc-tab-dot {
  display: inline-block;
  width: 6px;
  height: 6px;
  margin-left: 5px;
  vertical-align: 1px;
  border-radius: 50%;
  background: var(--dsw-alias-label-secondary);
}
.bc-tab-dot[data-tone='warn'] {
  background: var(--dsw-alias-state-warning-primary, #e0b341);
}
.bc-tab-panel {
  display: flex;
  flex-direction: column;
}
.bc-tab-section {
  margin-bottom: 14px;
}
.bc-tab-section > h4 {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.bc-tab-hint {
  margin-top: 6px;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
}

.bc-index-health {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.bc-index-health h4 {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: var(--dsw-alias-label-primary);
}
.bc-index-note {
  margin-left: 6px;
  font-size: 11px;
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary);
}
.bc-index-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 3px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-index-row strong {
  font-weight: 500;
  color: var(--dsw-alias-label-primary);
  text-align: right;
}
.bc-index-warn {
  color: var(--dsw-alias-state-warning-primary, #e0b341) !important;
}
.bc-index-sample {
  font-weight: 400;
  color: var(--dsw-alias-label-tertiary);
}
.bc-index-domain-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 90px auto;
  gap: 8px;
  align-items: center;
  padding: 3px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-index-domain-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.bc-index-domain-bar {
  height: 4px;
  border-radius: 2px;
  overflow: hidden;
  background: var(--dsw-alias-bg-layer-2, rgba(128, 128, 128, 0.14));
}
.bc-index-domain-bar > div {
  height: 100%;
  border-radius: 2px;
  background: var(--dsw-alias-label-primary, #f9fafb);
}
.bc-index-domain-row > span:last-child {
  font-variant-numeric: tabular-nums;
  text-align: right;
}

.bc-cron-alert {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
  margin: 4px 0 8px;
  padding: 6px 8px;
  border: 1px solid color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 35%, transparent);
  border-radius: 8px;
  background: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #e0b341) 8%, transparent);
  font-size: 11.5px;
  color: var(--dsw-alias-label-secondary);
}
.bc-cron-alert-text {
  color: var(--dsw-alias-label-primary);
}
.bc-cron-alert-actions {
  display: inline-flex;
  gap: 6px;
  margin-left: auto;
}
.bc-cron-flag {
  margin-left: 6px;
  padding: 0 5px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  font-size: 10px;
  color: var(--dsw-alias-label-tertiary);
}
.bc-cron-row[data-zombie='true'] {
  opacity: 0.55;
}

.bc-cron-filter {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  margin: 6px 0 4px;
}
.bc-cron-filter-input {
  flex: 1 1 120px;
  min-width: 100px;
  padding: 2px 8px;
  border: 1px solid var(--dsw-alias-border-l2);
  border-radius: 6px;
  background: transparent;
  color: var(--dsw-alias-label-primary);
  font-size: 12px;
}
.bc-cron-filter-count {
  color: var(--dsw-alias-label-tertiary);
  font-weight: 400;
}

.bc-cron-all {
  margin-top: 6px;
}
.bc-cron-all > summary {
  cursor: pointer;
  list-style: none;
  padding: 2px 0;
  font-size: 11.5px;
  color: var(--dsw-alias-label-tertiary);
  user-select: none;
}
.bc-cron-all > summary::-webkit-details-marker {
  display: none;
}
.bc-cron-all > summary::before {
  content: '▸';
  margin-right: 6px;
  display: inline-block;
  transition: transform 0.12s ease;
}
.bc-cron-all[open] > summary::before {
  transform: rotate(90deg);
}
.bc-cron-all-list {
  margin-top: 4px;
  padding-left: 2px;
}

.bc-cron-row {
  display: grid;
  grid-template-columns: 8px minmax(0, 1fr) auto auto;
  gap: 8px;
  align-items: center;
  padding: 3px 0;
  font-size: 12px;
  color: var(--dsw-alias-label-secondary);
}
.bc-cron-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--dsw-alias-state-success-primary, #3fb950);
}
.bc-cron-row[data-status='warn'] .bc-cron-dot {
  background: var(--dsw-alias-state-warning-primary, #e0b341);
}
.bc-cron-row[data-status='bad'] .bc-cron-dot {
  background: var(--dsw-alias-state-error-primary, #e35d6a);
}
.bc-cron-row[data-status='unknown'] .bc-cron-dot {
  background: var(--dsw-alias-label-tertiary, #8b8b94);
}
.bc-cron-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  font-family: var(--ds-font-family-code, monospace);
}
.bc-cron-age {
  color: var(--dsw-alias-label-primary);
  font-variant-numeric: tabular-nums;
}
.bc-cron-interval {
  color: var(--dsw-alias-label-tertiary);
  font-variant-numeric: tabular-nums;
}

.bc-index-health {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.bc-index-section {
  display: block;
  margin: 0 0 4px;
  padding: 0 0 8px;
  border-bottom: 1px solid var(--dsw-alias-border-l1);
}
.bc-index-section:last-child {
  border-bottom: 0;
}
.bc-index-section > summary {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 0;
  cursor: pointer;
  list-style: none;
  user-select: none;
}
.bc-index-section > summary::-webkit-details-marker {
  display: none;
}
.bc-index-section > summary::before {
  content: '▸';
  color: var(--dsw-alias-label-tertiary);
  font-size: 10px;
  transition: transform 0.12s ease;
}
.bc-index-section[open] > summary::before {
  transform: rotate(90deg);
}
.bc-index-section > summary h4 {
  margin: 0;
}
.bc-index-section > summary:hover h4 {
  color: var(--dsw-alias-label-primary);
}
.bc-auto {
  display: flex;
  flex-direction: column;
}`;
		//#endregion
		//#region src/ui/styles.ts
		/**
		* 控制台样式表：拆分后的 CSS 片段按原顺序拼接，挂载时文本注入 <head>。
		*
		* 片段位于 ./styles/ 下，按 base → panel → trend → graph → settings → cards → dialogs → log → responsive
		* 的顺序拼接；调整顺序前先确认选择器覆盖关系。
		*/
		const STYLE_ID = "dsh-brain-console-styles";
		const STYLES = "\n" + [
			base,
			panel,
			trend,
			graph,
			settings,
			cards,
			dialogs,
			log,
			responsive
		].join("\n") + "\n";
		/**
		* 注入控制台样式表。已有同 id 的元素时改写其内容，HMR 重新求值也会带上新样式。
		*/
		function ensureConsoleStyles() {
			if (typeof document === "undefined") return;
			const existing = document.getElementById(STYLE_ID);
			if (existing instanceof HTMLStyleElement) {
				existing.textContent = STYLES;
				return;
			}
			const element = document.createElement("style");
			element.id = STYLE_ID;
			element.textContent = STYLES;
			document.head.append(element);
		}
		//#endregion
		//#region src/page.tsx
		/**
		* ConsolePage — TiSenT Brain 面板（大脑各项服务的查看与人工启停）。
		*
		* 数据源是独立进程 `brain_manager`（127.0.0.1:19998）。本页面**只做组合与下发**：
		* 轮询、日志、历史、动作都拆在 `hooks/` 里，这里只保留弹窗开关、派生值、快捷键和 JSX。
		*
		* 布局：
		*   1) 标题行 —— 运行计数、最后刷新、刷新图标与「更多」菜单（备份 / 清理 / 开机启动）
		*   2) 概览指标带 —— 只读观察值（库大小/边/笔记/记忆/失败边/上次备份）
		*   3) 分组卡片 —— 状态灯 + 名称/端口/说明/运行信息 + 图标操作（日志/启停）
		*   4) 底部日志控制台 —— 常驻面板，不遮挡卡片
		*/
		ensureConsoleStyles();
		/**
		* 渲染大脑控制台。
		* @returns 页面元素
		*/
		function ConsolePage() {
			const { history, refreshHistory } = useHistory();
			const feed = useConsoleFeed(() => {
				refreshHistory();
			});
			const logDock = useLogDock();
			const actions = useConsoleActions({
				units: feed.units,
				load: feed.load,
				log: logDock.log,
				readLog: logDock.readLog
			});
			const dialogs = usePanelDialogState();
			const prefs = usePanelPrefs();
			const units = useUnitGroups(feed.units, prefs.prefs, prefs.toggleGroupCollapsed);
			const cronAlerts = useCronAlerts(feed.updatedAt);
			const controls = useManagerControls({
				autostart: feed.autostart,
				reload: feed.load,
				setActionError: actions.setActionError
			});
			const disk = useDiskAlert(feed.updatedAt);
			useConsoleShortcuts({
				refresh: () => void feed.load(true),
				closeLog: logDock.closeLog
			});
			const [settingsOpen, setSettingsOpen] = (0, react.useState)(false);
			const [graphOpen, setGraphOpen] = (0, react.useState)(false);
			const downloadDiagnostics = () => {
				downloadUrl(diagnosticsBundleUrl(), "brain-diagnostics.zip");
			};
			const busy = controls.workingBusy ?? actions.busy;
			const handleAction = (name, action) => {
				if (action === "stop") {
					const runningDependents = feed.units.filter((unit) => unit.running && (unit.depends ?? []).includes(name)).map((unit) => unit.name);
					if (runningDependents.length > 0) {
						dialogs.setStopUnit({
							name,
							dependents: runningDependents
						});
						return;
					}
				}
				actions.act(name, action);
			};
			const confirmClearLog = async () => {
				try {
					await logDock.clearLogNow();
				} catch (error) {
					actions.setActionError(`${logDock.logName ?? "日志"} 清空失败：${reasonOf(error)}`);
				} finally {
					dialogs.closeDialog("clearLog");
				}
			};
			const focusAbnormal = () => {
				document.querySelector("article.bc-card[data-abnormal=\"true\"]")?.scrollIntoView({
					behavior: "smooth",
					block: "center"
				});
			};
			const now = Date.now();
			const detailUnit = findDetailUnit(feed.units, dialogs.detailName);
			(0, react.useEffect)(() => {
				if (feed.overview !== null && history === null) refreshHistory();
			}, [
				feed.overview,
				history,
				refreshHistory
			]);
			(0, react.useEffect)(() => {
				if (!feed.loaded || !prefs.prefs.logDockOpen || prefs.prefs.lastLogUnit === "") return;
				if (logDock.logName !== null) return;
				if (!feed.units.some((unit) => unit.name === prefs.prefs.lastLogUnit)) return;
				logDock.readLog(prefs.prefs.lastLogUnit);
			}, [
				feed.loaded,
				feed.units,
				prefs.prefs.logDockOpen,
				prefs.prefs.lastLogUnit,
				logDock.logName,
				logDock.readLog
			]);
			return /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
				className: "bc-root",
				children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
					className: "bc-scroll",
					children: /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
						className: "bc-inner",
						children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(PanelHeader, {
							unitsCount: feed.units.length,
							runningCount: units.running,
							autostart: feed.autostart,
							abnormalCount: units.abnormalCount,
							cronAlerts,
							diskFree: disk.diskFree,
							diskPercent: disk.diskPercent,
							diskThresholds: disk.diskThresholds,
							refreshing: feed.refreshing,
							busy,
							onFocusAbnormal: focusAbnormal,
							onOpenIndex: dialogs.openIndex,
							onOpenStorage: dialogs.openStorage,
							onOpenGraph: () => setGraphOpen(true),
							onOpenSettings: () => setSettingsOpen(true),
							onRefresh: () => void feed.load(true),
							onBackup: () => void actions.backup(),
							onPrune: dialogs.openBackup,
							onCaches: dialogs.openCache,
							onAutoRecover: dialogs.openAutoRecover,
							onCheckup: dialogs.openCheckup,
							onDependencies: dialogs.openDependency,
							onDiagnostics: downloadDiagnostics,
							onToggleAutostart: () => void controls.toggleAutostart(),
							onShutdown: dialogs.openShutdown
						}), settingsOpen ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(SettingsPage, {
							onBack: () => setSettingsOpen(false),
							onDiskThresholdsChanged: disk.setDiskThresholds
						}) : graphOpen ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)(GraphView, { onBack: () => setGraphOpen(false) }) : /* @__PURE__ */ (0, react_jsx_runtime.jsxs)(react_jsx_runtime.Fragment, { children: [
							/* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConsoleNotices, {
								connectionError: feed.connectionError,
								apiBase: apiBaseUrl(),
								busy,
								actionError: actions.actionError,
								onStartManager: () => void controls.startManager(),
								onRetry: () => void feed.load(true),
								onDismissActionError: () => actions.setActionError(null)
							}),
							feed.overview !== null && /* @__PURE__ */ (0, react_jsx_runtime.jsx)(OverviewTiles, {
								overview: feed.overview,
								now,
								history,
								onOpenTrend: (key) => dialogs.setTrend(key)
							}),
							!feed.loaded ? /* @__PURE__ */ (0, react_jsx_runtime.jsxs)("div", {
								className: "bc-loading",
								children: [/* @__PURE__ */ (0, react_jsx_runtime.jsx)(StateDot, { state: "ongoing" }), "正在连接 brain_manager…"]
							}) : feed.units.length === 0 ? feed.connectionError === null ? /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
								className: "bc-empty",
								children: "管理器没有返回受管单元"
							}) : null : units.groups.map((group) => /* @__PURE__ */ (0, react_jsx_runtime.jsx)(UnitSection, {
								group,
								members: feed.units.filter((unit) => unit.group === group),
								now,
								busy,
								logName: logDock.logName,
								dependents: units.dependentsByUnit,
								onLog: logDock.toggleLog,
								onAction: handleAction,
								onStartAll: (group) => void actions.startGroup(group),
								onStopAll: (group) => dialogs.setStopGroup({
									group,
									names: feed.units.filter((unit) => unit.group === group && unit.running).map((unit) => unit.name)
								}),
								onRestartAll: (group) => dialogs.setRestartGroup({
									group,
									names: feed.units.filter((unit) => unit.group === group && unit.running).map((unit) => unit.name)
								}),
								onToggleEnabled: (name, enabled) => void actions.setUnitEnabled(name, enabled),
								onAdopt: (name) => void actions.adoptUnit(name),
								onDetail: (name) => dialogs.setDetailName(name),
								collapsed: prefs.prefs.collapsedGroups.includes(group),
								onToggleCollapse: prefs.toggleGroupCollapsed
							}, group))
						] })]
					})
				}), /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConsoleDialogs, {
					open: dialogs.open,
					trend: dialogs.trend,
					detailUnit,
					stopGroup: dialogs.stopGroup,
					restartGroup: dialogs.restartGroup,
					stopUnit: dialogs.stopUnit,
					units: feed.units,
					dependentsByUnit: units.dependentsByUnit,
					history,
					now,
					running: units.running,
					busy,
					actions,
					logDock,
					onClose: dialogs.closeDialog,
					onCloseTrend: () => dialogs.setTrend(null),
					onCloseDetail: () => dialogs.setDetailName(null),
					onCloseStopGroup: () => dialogs.setStopGroup(null),
					onCloseRestartGroup: () => dialogs.setRestartGroup(null),
					onCloseStopUnit: () => dialogs.setStopUnit(null),
					onOpenFailed: dialogs.showFailed,
					onOpenUnit: (name) => {
						dialogs.closeDialog("dependency");
						dialogs.setDetailName(name);
					},
					onChanged: () => void feed.load(),
					onShutdown: () => void controls.shutdownManager(),
					onClearLog: () => void confirmClearLog()
				})]
			});
		}
		//#endregion
		//#region src/client.tsx
		/**
		* Browser half: 把「TiSenT Brain」注册为左侧栏入口 + 主面板页面。
		*
		* 与 dsh-obsidian-vault 同一套 slots 契约：
		*   sidebar.panellist（左侧栏入口，带图标） + main（面板页面本体）
		* 两个贡献都先 inject 再 register，激活顺序无关。
		*/
		/** Services the browser half reads. */
		const inject = ["slots"];
		const PANEL_ID = "brain-console";
		/**
		* 页面外壳：先向宿主读管理器地址，再挂载真实面板。
		* 宿主路由不可用时回退 api.ts 的默认地址，不阻塞面板。
		*/
		function ConsoleRoot() {
			const [ready, setReady] = (0, react.useState)(false);
			(0, react.useEffect)(() => {
				(async () => {
					try {
						const response = await fetch("/brain-console/api/config", { cache: "no-store" });
						if (response.ok) {
							const data = await response.json();
							if (typeof data.managerUrl === "string" && data.managerUrl !== "") setApiBase(data.managerUrl);
						}
					} catch {} finally {
						setReady(true);
					}
				})();
			}, []);
			if (!ready) return /* @__PURE__ */ (0, react_jsx_runtime.jsx)("div", {
				className: "bc-loading",
				children: "读取管理器配置…"
			});
			return /* @__PURE__ */ (0, react_jsx_runtime.jsx)(ConsolePage, {});
		}
		function apply(ctx) {
			ctx.effect(() => ctx.slots.inject("sidebar.panellist", () => ctx.slots.register({
				name: "sidebar.panellist",
				id: PANEL_ID,
				order: 30,
				label: () => "TiSenT Brain"
			}, BrainConsoleIcon)), "brain-console: panel entry");
			ctx.effect(() => ctx.slots.inject("main", () => ctx.slots.register({
				name: "main",
				key: PANEL_ID
			}, ConsoleRoot)), "brain-console: page");
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map