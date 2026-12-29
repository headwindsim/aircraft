// Copyright (c) 2023-2024 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

/* eslint-disable no-console */
/* eslint-disable no-underscore-dangle */
import { PopUpDialog } from '@flybywiresim/fbw-sdk';

/**
 * Contains the ${aircraft}_build_info.json file's information in a structured way.
 */
export interface BuildInfo {
  built: string;
  ref: string;
  sha: string;
  actor: string;
  eventName: string;
  prettyReleaseName: string;
  version: string;
  /** The CDN folder this build was uploaded to. Empty for local and pull request builds. */
  cdnPath: string;
  /** The version this build has in the modules.json of that folder. Empty for local and pull request builds. */
  cdnVersion: string;
}

/**
 * The build that is currently available in a CDN folder.
 */
interface CdnBuild {
  version: string;
  uploaded: Date;
}

/**
 * How builds from a CDN folder are presented to the user.
 */
interface CdnEdition {
  name: string;
  /** How many days newer the build on the CDN must be before the user is notified. */
  graceDays: number;
}

/**
 * Structure of the version info.
 */
export interface VersionInfoData {
  version: string;
  major: number;
  minor: number;
  patch: number;
  branch: string;
  commit: string;
}

export enum KnowBranchNames {
  rel = 'Stable',
  dev = 'Development',
  exp = 'Experimental',
}

export enum FbwBuildEdition {
  Unknown = 0,
  Stable,
  Development,
  Experimental,
}

/**
 * Provides functions to check the version of the aircraft against the build that is currently available in the CDN
 * folder it came from, which is the one the Headwind Simulations Installer offers.
 */
export class AircraftCdnVersionChecker {
  private static readonly CDN_URL = 'https://cdn.headwindsim.net';

  /** The CDN folders of the aircraft. Development and experimental get new builds too often to notify about each one. */
  private static readonly CDN_EDITIONS: Record<string, CdnEdition | undefined> = {
    release: { name: 'Stable', graceDays: 0 },
    staging: { name: 'Staging', graceDays: 0 },
    preview: { name: 'Preview', graceDays: 0 },
    development: { name: 'Development', graceDays: 3 },
    experimental: { name: 'Experimental', graceDays: 3 },
  };

  private static versionChecked = false;

  private static buildInfo?: BuildInfo;

  /** Promises awaiting fetching of the build info. */
  private static readonly buildInfoAwaiters: {
    resolve: (buildInfo: BuildInfo) => void;
    reject: (reason?: any) => void;
  }[] = [];

  /**
   * Checks if the aircraft version is outdated and shows a popup if it is.
   *
   * @returns true if the aircraft version has been checked, false if no check has been commenced.
   */
  public static async checkVersion(aircraft: string): Promise<boolean> {
    console.log(`Checking aircraft version for A/C project: ${aircraft}`);

    // reset previous check data
    this.versionChecked = false;
    this.setOutdatedVersionFlag(false);

    try {
      const buildInfo = await this.getBuildInfo(aircraft);
      if (!buildInfo.cdnPath || !buildInfo.cdnVersion) {
        console.log(`Aircraft ${aircraft} - not a build from the CDN. Skipping version check.`);
        return false;
      }

      if (this.checkOutdated(buildInfo, await this.getCdnBuild(buildInfo.cdnPath))) {
        this.setOutdatedVersionFlag(true);
        console.log(`Aircraft ${aircraft} - version outdated`);
      } else {
        console.log(`Aircraft ${aircraft} - version ok`);
      }
      this.versionChecked = true;
    } catch (error) {
      console.error('Version check failed: ', error);
    }

    return this.versionChecked;
  }

  /** Fetches the build info from the VFS and resolves or rejects all the awaiting promises. */
  private static async fetchBuildInfo(aircraft: string): Promise<void> {
    try {
      const response = await fetch(`/VFS/${aircraft}_build_info.json`);
      const json = await response.json();
      this.buildInfo = {
        built: json.built,
        ref: json.ref,
        sha: json.sha,
        actor: json.actor,
        eventName: json.event_name,
        prettyReleaseName: json.pretty_release_name,
        version: json.version,
        cdnPath: json.cdn_path ?? '',
        cdnVersion: json.cdn_version ?? '',
      };

      for (const awaiter of AircraftCdnVersionChecker.buildInfoAwaiters) {
        awaiter.resolve(this.buildInfo);
      }
    } catch (e) {
      for (const awaiter of AircraftCdnVersionChecker.buildInfoAwaiters) {
        awaiter.reject(e);
      }
    } finally {
      AircraftCdnVersionChecker.buildInfoAwaiters.length = 0;
    }
  }

  /**
   * Reads the ${aircraft}_build_info.json file and returns the data a BuildInfo object.
   * It returns a cached version if it has been read before as the file is not expected to change
   * during the MSFS session.
   *
   * @returns Promise on a BuildInfo object
   */
  public static async getBuildInfo(aircraft: string): Promise<BuildInfo> {
    if (this.buildInfo) {
      return this.buildInfo;
    }

    const ret = new Promise<BuildInfo>((resolve, reject) => {
      AircraftCdnVersionChecker.buildInfoAwaiters.push({ resolve, reject });
    });
    if (this.buildInfoAwaiters.length === 1) {
      AircraftCdnVersionChecker.fetchBuildInfo(aircraft);
    }
    return ret;
  }

  /**
   * Parses the version string and returns the version info as VersionInfoData object.
   * Note: public because of jest test
   *
   * @param versionString as provided by the ${aircraft}_build_info.json file.
   * @throws Error if the version string is not in the correct format.
   */
  public static getVersionInfo(aircraft: string, versionString: string): VersionInfoData {
    const matchBuildInfo = versionString.match(new RegExp(`^${aircraft}-v?((\\d+)\\.(\\d+)\\.(\\d+))-(.*)\\.(.{7})$`));
    if (matchBuildInfo) {
      return {
        version: matchBuildInfo[1],
        major: parseInt(matchBuildInfo[2], 10),
        minor: parseInt(matchBuildInfo[3], 10),
        patch: parseInt(matchBuildInfo[4], 10),
        branch: matchBuildInfo[5],
        commit: matchBuildInfo[6],
      };
    }
    throw new Error('Invalid version format');
  }

  /**
   * Gets the current aircraft edition (same meaning as package.json edition property).
   * @param aircraft The aircraft prefix for the current aircraft.
   * @returns The detected edition or {@link FbwBuildEdition.Unknown} if not known.
   */
  public static async getEdition(aircraft: string): Promise<FbwBuildEdition> {
    try {
      const buildInfo = await AircraftCdnVersionChecker.getBuildInfo(aircraft);
      const versionInfo = AircraftCdnVersionChecker.getVersionInfo(aircraft, buildInfo.version);
      switch ((KnowBranchNames as any)[versionInfo.branch]) {
        case KnowBranchNames.rel:
          return FbwBuildEdition.Stable;
        case KnowBranchNames.dev:
          return FbwBuildEdition.Development;
        case KnowBranchNames.exp:
          return FbwBuildEdition.Experimental;
      }
    } catch (e) {
      console.warn('Failed to fetch edition', e);
    }
    return FbwBuildEdition.Unknown;
  }

  public static async setEditionLocalVar(aircraft: string): Promise<unknown> {
    try {
      const edition = await AircraftCdnVersionChecker.getEdition(aircraft);
      return SimVar.SetSimVarValue('L:FBW_BUILD_EDITION', 'enum', edition);
    } catch (_e) {
      return SimVar.SetSimVarValue('L:FBW_BUILD_EDITION', 'enum', FbwBuildEdition.Unknown);
    }
  }

  /**
   * Retrieves the build that is currently available in the given CDN folder.
   *
   * @param cdnPath
   * @throws Error if the CDN does not provide a usable modules.json.
   * @private
   */
  private static async getCdnBuild(cdnPath: string): Promise<CdnBuild> {
    const response = await fetch(`${this.CDN_URL}/${cdnPath}/modules.json`, { cache: 'no-store' });
    if (!response.ok) {
      throw new Error(`CDN returned status ${response.status} for ${cdnPath}`);
    }

    const { version } = await response.json();
    const uploaded = new Date(response.headers.get('Last-Modified') ?? '');
    if (!version || Number.isNaN(uploaded.getTime())) {
      throw new Error(`CDN returned no version or upload date for ${cdnPath}`);
    }

    return { version, uploaded };
  }

  /**
   * Checks if the given build is outdated and shows a notification if it is.
   *
   * @param buildInfo
   * @param cdnBuild
   * @returns true if the build is outdated, false otherwise.
   * @private
   */
  private static checkOutdated(buildInfo: BuildInfo, cdnBuild: CdnBuild): boolean {
    const folder = buildInfo.cdnPath.split('/').pop() ?? '';
    const edition = this.CDN_EDITIONS[folder] ?? { name: folder, graceDays: 0 };
    const built = new Date(buildInfo.built);

    if (buildInfo.cdnVersion === cdnBuild.version || cdnBuild.uploaded <= this.addDays(built, edition.graceDays)) {
      return false;
    }

    const currentVersion = `${buildInfo.cdnVersion} (${built.toUTCString()})`;
    const newestVersion = `${cdnBuild.version} (${cdnBuild.uploaded.toUTCString()})`;
    console.log(`New version available: ${currentVersion} ==> ${newestVersion}`);
    this.showVersionPopup(edition.name, currentVersion, newestVersion);
    return true;
  }

  /**
   * Adds a given number of days to a given Date object
   *
   * @param date
   * @param days
   * @private
   */
  private static addDays(date: Date, days: number): Date {
    const result = new Date(date);
    result.setDate(date.getDate() + days);
    return result;
  }

  /**
   * Show a version info modal if the aircraft version is outdated
   *
   * @param branchName
   * @param currentVersion
   * @param releaseVersion
   * @private
   */
  private static showVersionPopup(branchName: string, currentVersion: string, releaseVersion: string) {
    // TODO: Make translation work - move translation from EFB to shared
    const dialog = new PopUpDialog();
    dialog.showInformation(
      'New Version Available',
      `<div style="font-size: 120%; text-align: left;">
                        You are using the ${branchName} edition with version: <br>
                        <strong>${currentVersion}</strong><br><br>

                        Latest ${branchName} version is <br>
                        <strong>${releaseVersion}</strong><br/><br/>

                        Please update your aircraft using the Headwind Simulations Installer.
                    </div>`,
      'normal',
      () => {},
    );
  }

  /**
   *Set the L:A32NX_OUTDATED_VERSION flag to true or false
   *
   * @param b
   * @private
   */
  private static setOutdatedVersionFlag(b: boolean) {
    // FIXME allow configuring LVar depending on plane
    SimVar.SetSimVarValue('L:A32NX_OUTDATED_VERSION', 'Bool', b ? 1 : 0);
  }

  /**
   * Returns true if at least one valid version check has been done. This can be called before
   * calling checkVersion to avoid checking multiple times.
   *
   * @returns true if at least one valid version check has been done.
   */
  public static get isVersionChecked(): boolean {
    return this.versionChecked;
  }
}
