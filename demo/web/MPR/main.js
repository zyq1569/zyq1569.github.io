import vtkVolumeMapper
  from '@kitware/vtk.js/Rendering/Core/VolumeMapper';

import vtkVolume
  from '@kitware/vtk.js/Rendering/Core/Volume';

import vtkColorTransferFunction
  from '@kitware/vtk.js/Rendering/Core/ColorTransferFunction';

import vtkPiecewiseFunction
  from '@kitware/vtk.js/Common/DataModel/PiecewiseFunction';

let volumeActor = null;
let volumeMapper = null;
let displayMode = 'intersection';

import '@kitware/vtk.js/Rendering/Profiles/All';

import vtkActor from '@kitware/vtk.js/Rendering/Core/Actor';
import vtkAnnotatedCubeActor from '@kitware/vtk.js/Rendering/Core/AnnotatedCubeActor';
import vtkGenericRenderWindow from '@kitware/vtk.js/Rendering/Misc/GenericRenderWindow';
import vtkImageMapper from '@kitware/vtk.js/Rendering/Core/ImageMapper';
import vtkImageReslice from '@kitware/vtk.js/Imaging/Core/ImageReslice';
import vtkImageSlice from '@kitware/vtk.js/Rendering/Core/ImageSlice';
import vtkInteractorStyleImage from '@kitware/vtk.js/Interaction/Style/InteractorStyleImage';
import vtkInteractorStyleTrackballCamera from '@kitware/vtk.js/Interaction/Style/InteractorStyleTrackballCamera';
import vtkMath from '@kitware/vtk.js/Common/Core/Math';
import vtkMapper from '@kitware/vtk.js/Rendering/Core/Mapper';
import vtkOutlineFilter from '@kitware/vtk.js/Filters/General/OutlineFilter';
import vtkOrientationMarkerWidget from '@kitware/vtk.js/Interaction/Widgets/OrientationMarkerWidget';
import vtkResliceCursorWidget from '@kitware/vtk.js/Widgets/Widgets3D/ResliceCursorWidget';
import vtkWidgetManager from '@kitware/vtk.js/Widgets/Core/WidgetManager';
import vtkSphereSource from '@kitware/vtk.js/Filters/Sources/SphereSource';
import vtkXMLImageDataReader from '@kitware/vtk.js/IO/XML/XMLImageDataReader';

import { CaptureOn } from '@kitware/vtk.js/Widgets/Core/WidgetManager/Constants';
import { SlabMode } from '@kitware/vtk.js/Imaging/Core/ImageReslice/Constants';

import {
  xyzToViewType,
  InteractionMethodsName,
} from '@kitware/vtk.js/Widgets/Widgets3D/ResliceCursorWidget/Constants';

import GUI from 'lil-gui';

// ============================================================
// 1. Global configuration
// ============================================================

const $ = (id) => document.getElementById(id);

const viewColors = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
  [0.5, 0.5, 0.5],
];

const viewNames = [
  'SAGITTAL',
  'CORONAL',
  'AXIAL',
  '3D',
];

const viewAttributes = [];

const widget = vtkResliceCursorWidget.newInstance();
const widgetState = widget.getWidgetState();

widgetState
  .getStatesWithLabel('sphere')
  .forEach((handle) => handle.setScale1(20));

const appCursorStyles = {
  translateCenter: 'move',
  rotateLine: 'alias',
  translateAxis: 'pointer',
  default: 'default',
};

const guiParams = {
  Translation: true,
  ShowRotation: true,
  Rotation: true,
  KeepOrthogonality: true,
  ScaleInPixels: true,
  Opacity: 128,
  SlabMode: 'MEAN',
  SlabNumberOfSlices: 1,
  Interpolation: 'Nearest',
  WindowLevel: true,
};

const initialPlanesState = {
  ...widgetState.getPlanes(),
};

let view3D = null;
let currentImage = null;
let currentReader = null;
let slabNumberOfSlices = null;
let mprEventsRegistered = false;
// 3D 外轮廓 Actor
let outlineActor = null;

// ============================================================
// 2. Helper functions
// ============================================================

function createRGBStringFromRGBValues(rgb) {
  return `rgb(${rgb[0] * 255}, ${rgb[1] * 255}, ${rgb[2] * 255})`;
}

// ============================================================
// 3. Create four rendering containers
// ============================================================

const container = $('mpr-root');

if (!container) {
  throw new Error('Cannot find #mpr-root in index.html');
}

for (let i = 0; i < 4; i++) {
  const elementParent = document.createElement('div');
  elementParent.className = 'view';

  const element = document.createElement('div');
  element.style.width = '100%';
  element.style.height = '100%';

  elementParent.appendChild(element);

  const label = document.createElement('div');
  label.className = 'view-label';
  label.textContent = viewNames[i];

  elementParent.appendChild(label);
  container.appendChild(elementParent);

  const grw = vtkGenericRenderWindow.newInstance();
  grw.setContainer(element);
  grw.resize();

  const obj = {
    renderWindow: grw.getRenderWindow(),
    renderer: grw.getRenderer(),
    interactor: grw.getInteractor(),
    widgetManager: vtkWidgetManager.newInstance(),
    fullScreenRenderWindow: grw,
    elementParent,
    element,
  };

  obj.renderer.getActiveCamera().setParallelProjection(true);
  // 为三个 MPR 视图设置不同的相机方向
  const camera = obj.renderer.getActiveCamera();

  if (i === 0) {
    // SAGITTAL
    camera.setViewUp(0, 0, 1);
  } else if (i === 1) {
    // CORONAL
    camera.setViewUp(0, 0, 1);
  } else if (i === 2) {
    // AXIAL
    camera.setViewUp(0, 1, 0);
  }
  obj.renderer.setBackground(0, 0, 0);
  obj.widgetManager.setRenderer(obj.renderer);

  if (i < 3) {
    obj.interactor.setInteractorStyle(
      vtkInteractorStyleImage.newInstance()
    );

    obj.widgetInstance = obj.widgetManager.addWidget(
      widget,
      xyzToViewType[i]
    );

    // obj.widgetInstance.setScaleInPixels(true);
    // obj.widgetInstance.setHoleWidth(50);
    // obj.widgetInstance.setInfiniteLine(false);
    // obj.widgetInstance.setKeepOrthogonality(true);
    // obj.widgetInstance.setCursorStyles(appCursorStyles);
    // ==========================================
    // ResliceCursorWidget 显示配置
    // ==========================================

    obj.widgetInstance.setScaleInPixels(true);

    // 中心区域大小
    obj.widgetInstance.setHoleWidth(20);

    // 显示有限长度的十字线
    obj.widgetInstance.setInfiniteLine(false);

    // 保持三个切面正交
    obj.widgetInstance.setKeepOrthogonality(true);

    // 鼠标交互样式
    obj.widgetInstance.setCursorStyles(appCursorStyles);

    // ==========================================
    // 强制显示十字线
    // ==========================================

    // 十字线
    widgetState
      .getStatesWithLabel('line')
      .forEach((state) => {
        state.setVisible(true);
        state.setScale3(4, 4, 300);
      });

    // 中心控制点
    widgetState
      .getStatesWithLabel('center')
      .forEach((state) => {
        state.setVisible(true);
        state.setOpacity(255);
      });

    // 旋转控制点
    widgetState
      .getStatesWithLabel('rotation')
      .forEach((state) => {
        state.setVisible(true);
      });

    // 开启 Widget 交互
    obj.widgetManager.enablePicking();

    obj.widgetManager.setCaptureOn(CaptureOn.MOUSE_MOVE);

    obj.widgetManager.enablePicking();
    obj.widgetManager.setCaptureOn(CaptureOn.MOUSE_MOVE);
  } else {
    obj.interactor.setInteractorStyle(
      vtkInteractorStyleTrackballCamera.newInstance()
    );
    view3D = obj;
  }

  obj.reslice = vtkImageReslice.newInstance();
  obj.reslice.setSlabMode(SlabMode.MEAN);
  obj.reslice.setSlabNumberOfSlices(1);
  obj.reslice.setTransformInputSampling(false);
  obj.reslice.setAutoCropOutput(true);
  obj.reslice.setOutputDimensionality(2);

  obj.resliceMapper = vtkImageMapper.newInstance();
  obj.resliceMapper.setInputConnection(obj.reslice.getOutputPort());

  obj.resliceActor = vtkImageSlice.newInstance();
  obj.resliceActor.setMapper(obj.resliceMapper);

  obj.sphereActors = [];
  obj.sphereSources = [];

  for (let j = 0; j < 3; j++) {
    const sphere = vtkSphereSource.newInstance();
    sphere.setRadius(10);

    const mapper = vtkMapper.newInstance();
    mapper.setInputConnection(sphere.getOutputPort());

    const actor = vtkActor.newInstance();
    actor.setMapper(mapper);
    actor.getProperty().setColor(...viewColors[i]);
    actor.setVisibility(true);

    obj.sphereActors.push(actor);
    obj.sphereSources.push(sphere);
  }

  if (i < 3) {
    viewAttributes.push(obj);
  }

  const axes = vtkAnnotatedCubeActor.newInstance();

  axes.setDefaultStyle({
    text: '+X',
    fontStyle: 'bold',
    fontFamily: 'Arial',
    fontColor: 'black',
    faceColor: createRGBStringFromRGBValues(viewColors[0]),
    edgeThickness: 0.1,
    edgeColor: 'black',
  });

  axes.setXMinusFaceProperty({ text: '-X' });
  axes.setYPlusFaceProperty({ text: '+Y' });
  axes.setYMinusFaceProperty({ text: '-Y' });
  axes.setZPlusFaceProperty({ text: '+Z' });
  axes.setZMinusFaceProperty({ text: '-Z' });

  obj.orientationWidget = vtkOrientationMarkerWidget.newInstance({
    actor: axes,
    interactor: obj.renderWindow.getInteractor(),
  });

  obj.orientationWidget.setEnabled(true);
  obj.orientationWidget.setViewportCorner(
    vtkOrientationMarkerWidget.Corners.BOTTOM_RIGHT
  );
  obj.orientationWidget.setViewportSize(0.15);

  if (i < 3) {
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = 0;
    slider.max = 100;
    slider.step = 0.1;

    elementParent.appendChild(slider);
    obj.slider = slider;
  }
}

// ============================================================
// 4. Update reslice
// ============================================================

function updateReslice(context) {
  const modified = widget.updateReslicePlane(
    context.reslice,
    context.viewType
  );

  if (modified) {
    const resliceAxes = context.reslice.getResliceAxes();
    context.actor.setUserMatrix(resliceAxes);

    const planeSource = widget.getPlaneSource(context.viewType);

    context.sphereSources[0].setCenter(planeSource.getOrigin());
    context.sphereSources[1].setCenter(planeSource.getPoint1());
    context.sphereSources[2].setCenter(planeSource.getPoint2());
  }

  widget.updateCameraPoints(
    context.renderer,
    context.viewType,
    context.resetFocalPoint,
    context.computeFocalPointOffset
  );

  return modified;
}
// ============================================================
// 5. Register MPR interaction events
// 每个 MPR Widget 只注册一次
// ============================================================

function registerMPRInteractionEvents() {
  // 已注册就不再重复注册
  if (mprEventsRegistered) {
    return;
  }
  viewAttributes.forEach((obj) => {

    obj.widgetInstance.onInteractionEvent(() => {

      if (!currentImage) {
        return;
      }

      // 更新三个正交切片
      viewAttributes.forEach((target, index) => {

        updateReslice({
          viewType: xyzToViewType[index],
          reslice: target.reslice,
          actor: target.resliceActor,
          renderer: target.renderer,
          resetFocalPoint: false,
          computeFocalPointOffset: true,
          sphereSources: target.sphereSources,
        });

      });

      // 刷新三个 MPR 和交集视图
      renderAll();

    });

  });

}
// ============================================================
// 5. Render all views
// ============================================================

function renderAll(force3D = false) {

  // 始终刷新三个 MPR 视图
  viewAttributes.forEach((obj) => {
    obj.renderWindow.render();
  });

  // 只有交集模式才自动刷新第四视图
  if (
    view3D &&
    (displayMode === 'intersection' || force3D)
  ) {
    view3D.renderWindow.render();
  }

}

// ============================================================
// 6. Load VTI file
// ============================================================

async function loadVTI(file) {
  try {
    $('status').textContent = 'Loading VTI...';

    const buffer = await file.arrayBuffer();

    const reader = vtkXMLImageDataReader.newInstance();
    reader.parseAsArrayBuffer(buffer);

    const image = reader.getOutputData(0);

    if (!image) {
      throw new Error('Failed to parse VTI');
    }

    if (!image.getPointData().getScalars()) {
      throw new Error('VTI has no point scalars');
    }

    // currentReader = reader;
    // currentImage = image;

    // widget.setImage(image);
    currentReader = reader;
    currentImage = image;

    // 设置图像数据
    widget.setImage(image);
    // 注册 MPR 交互事件
    registerMPRInteractionEvents();
    // ======================================
    // 创建三维图像外轮廓
    // ======================================

    const outline = vtkOutlineFilter.newInstance();

    outline.setInputData(image);

    const outlineMapper = vtkMapper.newInstance();

    outlineMapper.setInputConnection(
      outline.getOutputPort()
    );

    outlineActor = vtkActor.newInstance();

    outlineActor.setMapper(outlineMapper);

    outlineActor.getProperty().setColor(
      0.8, 0.8, 0.8
    );

    outlineActor.getProperty().setLineWidth(1.5);
    // 创建 3D Volume
    createVolumeRendering(image);

    // 将十字线中心定位到图像中心
    widget.setCenter(image.getCenter());

    // 再次确保控制点可见
    widgetState
      .getStatesWithLabel('line')
      .forEach((state) => state.setVisible(true));

    widgetState
      .getStatesWithLabel('center')
      .forEach((state) => state.setVisible(true));

    //javascript
    // ============================================================
    // Initialize three MPR views
    // ============================================================

    viewAttributes.forEach((obj, i) => {

      // 设置图像数据
      obj.reslice.setInputData(image);

      // 添加切片 Actor 到各自的 MPR Renderer
      obj.renderer.addActor(obj.resliceActor);

      // 获取当前视图类型
      const viewType = xyzToViewType[i];

      // 将三个切片平面添加到第四视图
      obj.sphereActors.forEach((actor) => {
        view3D.renderer.addActor(actor);
      });

      view3D.renderer.addActor(obj.resliceActor);

      // 初始化切片位置和相机
      updateReslice({
        viewType,
        reslice: obj.reslice,
        actor: obj.resliceActor,
        renderer: obj.renderer,
        resetFocalPoint: true,
        computeFocalPointOffset: true,
        sphereSources: obj.sphereSources,
      });

    });

    // view3D.renderer.resetCamera();
    // view3D.renderer.resetCameraClippingRange();

    // renderAll();
    switchDisplayMode('intersection');

    renderAll();

    const dimensions = image.getDimensions();

    $('status').textContent =
      'Loaded: ' + dimensions.join(' × ');

    console.log('VTI dimensions:', dimensions);
    console.log('Spacing:', image.getSpacing());
    console.log('Origin:', image.getOrigin());
    console.log('Bounds:', image.getBounds());
  } catch (error) {
    console.error(error);
    $('status').textContent = 'Error: ' + error.message;
  }
}

// ============================================================
// 7. File input
// ============================================================

$('file').addEventListener('change', (event) => {
  const file = event.target.files[0];

  if (file) {
    loadVTI(file);
  }
});

// ============================================================
// 8. Slab controls
// ============================================================

const slabModes = {
  MIN: SlabMode.MIN,
  MAX: SlabMode.MAX,
  MEAN: SlabMode.MEAN,
  SUM: SlabMode.SUM,
};

function setSlabMode(mode) {
  viewAttributes.forEach((obj) => {
    obj.reslice.setSlabMode(slabModes[mode]);
  });

  renderAll();
}

function setSlabSlices(value) {
  viewAttributes.forEach((obj) => {
    obj.reslice.setSlabNumberOfSlices(Number(value));
  });

  renderAll();
}

// ============================================================
// 9. Interpolation
// ============================================================

function setInterpolation(mode) {
  const interpolation = mode === 'Linear' ? 1 : 0;

  viewAttributes.forEach((obj) => {
    obj.reslice.setInterpolationMode(interpolation);
  });

  renderAll();
}

// ============================================================
// 10. Reset
// ============================================================

function resetViews() {
  if (!currentImage) {
    return;
  }

  widget.setCenter(currentImage.getCenter());

  viewAttributes.forEach((obj, i) => {
    updateReslice({
      viewType: xyzToViewType[i],
      reslice: obj.reslice,
      actor: obj.resliceActor,
      renderer: obj.renderer,
      resetFocalPoint: true,
      computeFocalPointOffset: true,
      sphereSources: obj.sphereSources,
    });

    obj.renderer.resetCamera();
  });

  view3D.renderer.resetCamera();
  renderAll();
}

$('reset').addEventListener('click', resetViews);

// ============================================================
// 11. Resize
// ============================================================

const resizeObserver = new ResizeObserver(() => {
  viewAttributes.forEach((obj) => {
    obj.fullScreenRenderWindow.resize();
  });

  if (view3D) {
    view3D.fullScreenRenderWindow.resize();
  }

  renderAll();
});

resizeObserver.observe(container);

// ============================================================
// 12. Initial state
// ============================================================

console.log('VTK.js MPR workstation initialized');
console.log('Waiting for VTI file...');

function createVolumeRendering(image) {

  const scalars = image
    .getPointData()
    .getScalars();

  const range = scalars.getRange();

  const min = range[0];
  const max = range[1];

  const span = Math.max(max - min, 1);

  const colorFunction =
    vtkColorTransferFunction.newInstance();

  colorFunction.addRGBPoint(min, 0, 0, 0);
  colorFunction.addRGBPoint(min + span * 0.25, 0.25, 0.25, 0.25);
  colorFunction.addRGBPoint(min + span * 0.5, 0.55, 0.55, 0.55);
  colorFunction.addRGBPoint(min + span * 0.75, 0.85, 0.85, 0.85);
  colorFunction.addRGBPoint(max, 1, 1, 1);

  const opacityFunction =
    vtkPiecewiseFunction.newInstance();

  opacityFunction.addPoint(min, 0);
  opacityFunction.addPoint(min + span * 0.2, 0);
  opacityFunction.addPoint(min + span * 0.4, 0.04);
  opacityFunction.addPoint(min + span * 0.65, 0.16);
  opacityFunction.addPoint(max, 0.45);

  volumeMapper = vtkVolumeMapper.newInstance();

  volumeMapper.setInputData(image);

  volumeMapper.setSampleDistance(1);

  volumeActor = vtkVolume.newInstance();

  volumeActor.setMapper(volumeMapper);

  const property = volumeActor.getProperty();

  property.setRGBTransferFunction(0, colorFunction);
  property.setScalarOpacity(0, opacityFunction);

  property.setInterpolationTypeToLinear();

  property.setShade(true);
  property.setAmbient(0.25);
  property.setDiffuse(0.7);
  property.setSpecular(0.2);

}


function switchDisplayMode(mode) {

  if (!currentImage || !view3D) {
    return;
  }

  const renderer = view3D.renderer;

  // 清理第四视图
  renderer.removeAllViewProps();

  if (mode === 'intersection') {

    // =================================
    // 三切片交集模式
    // =================================

    if (outlineActor) {
      renderer.addActor(outlineActor);
    }

    viewAttributes.forEach((obj) => {

      if (obj.resliceActor) {
        renderer.addActor(obj.resliceActor);
      }

      if (obj.sphereActors) {
        obj.sphereActors.forEach((actor) => {
          renderer.addActor(actor);
        });
      }

    });

  } else if (mode === 'volume') {

    // =================================
    // 3D Volume Rendering 模式
    // =================================

    if (!volumeActor) {
      console.error('Volume actor has not been created');
      return;
    }

    renderer.addVolume(volumeActor);

  } else {
    console.error('Unknown display mode:', mode);
    return;
  }

  // =================================
  // 相机处理
  // =================================

  // 切换时根据当前显示对象调整相机
  renderer.resetCamera();

  renderer.resetCameraClippingRange();

  // 更新模式
  displayMode = mode;

  // 刷新第四视图
  view3D.renderWindow.render();

  // =================================
  // 更新按钮状态
  // =================================

  $('modeIntersection').classList.toggle(
    'active',
    mode === 'intersection'
  );

  $('modeVolume').classList.toggle(
    'active',
    mode === 'volume'
  );

}
$('modeIntersection').addEventListener('click', () => {

  switchDisplayMode('intersection');

});

$('modeVolume').addEventListener('click', () => {

  switchDisplayMode('volume');

});