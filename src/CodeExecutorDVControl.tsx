import { BaseControlParams, BaseControlState, BaseControl } from "@docsvision/webclient/System/BaseControl";
import { ControlImpl } from "@docsvision/webclient/System/ControlImpl";
import { r } from "@docsvision/webclient/System/Readonly";
import { CodeExecutor } from "./CodeExecutor";
import React from "react";

export class CodeExecutorControlParams extends BaseControlParams {
    @r jsObjectConfig: string
    @r code: string;
    @r executeImmediately: boolean;
    @r controlEvent: string;
    @r timeoutMs: number;
    @r pollingIntervalMs: number;
}

export interface ICodeExecutorControlState extends CodeExecutorControlParams, BaseControlState {
}

export class CodeExecutorControl extends BaseControl<CodeExecutorControlParams, ICodeExecutorControlState> {
    protected createParams() {
        return new CodeExecutorControlParams();
    }

    protected createImpl() {
        return new ControlImpl(this.props, this.state, this.renderControl.bind(this));
    }

    renderControl() {
        return (
            <CodeExecutor
                code={this.state.code}
                jsObjectConfig={this.state.jsObjectConfig}
                executeImmediately={this.state.executeImmediately}
                controlEvent={this.state.controlEvent}
                timeoutMs={this.state.timeoutMs}
                pollingIntervalMs={this.state.pollingIntervalMs} />
        );
    }
}