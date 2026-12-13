import { ConvMessage } from "@/types";
import { createContext } from "react";

export type ConvDownloadOptions = {
  force?: boolean;
};

export interface ConvContextProps {
  selectKeys: string[]
  convMessage: ConvMessage[]
  handleSelect: (key: string, checked: boolean) => void
  handleDownload: (convMessages: ConvMessage[], options?: ConvDownloadOptions) => void
  handlePlay: (convMessage: ConvMessage) => void
  handleDelete: (convMessage: ConvMessage) => void
  handleDownloadAll: () => void
  handleDownloadSelected: () => void
}

export const ConvContext = createContext<ConvContextProps>({
    selectKeys: [],
    convMessage: [],
    handleSelect: () => {},
    handleDownload: () => {},
    handlePlay: () => {},
    handleDelete: () => {},
    handleDownloadAll: () => {},
    handleDownloadSelected: () => {}
});
