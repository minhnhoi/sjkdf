import React, { useEffect, useState } from 'react';
import { Modal, Form, Button, Row, Col } from 'react-bootstrap';
import { DEFAULT_BANNER, loadBanner, saveBanner } from './bannerStore';

const BannerEditModal = ({ show, onClose, onSaved }) => {
  const [cfg, setCfg] = useState(loadBanner);

  useEffect(() => { if (show) setCfg(loadBanner()); }, [show]);

  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }));

  const handleSave = () => {
    saveBanner(cfg);
    onSaved?.(cfg);
    onClose?.();
  };

  const handleReset = () => setCfg({ ...DEFAULT_BANNER });

  return (
    <Modal show={show} onHide={onClose} centered size="lg" backdrop="static">
      <Modal.Header closeButton>
        <Modal.Title>Chỉnh sửa banner quảng cáo</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        <Form.Check
          type="switch"
          id="banner-enabled"
          label="Hiển thị banner"
          checked={cfg.enabled}
          onChange={(e) => set('enabled', e.target.checked)}
          className="mb-3"
        />
        <Form.Group className="mb-3">
          <Form.Label>Nội dung</Form.Label>
          <Form.Control
            as="textarea"
            rows={4}
            value={cfg.text}
            onChange={(e) => set('text', e.target.value)}
            placeholder={"Nhập nội dung banner...\nMỗi dòng là một câu, sẽ hiển thị lần lượt."}
          />
          <Form.Text muted>
            Xuống dòng (Enter) để thêm câu khác. Mỗi câu sẽ chạy hết một lượt trước khi hiện câu tiếp theo.
          </Form.Text>
        </Form.Group>
        <Form.Group className="mb-3">
          <Form.Label>Liên kết (tuỳ chọn)</Form.Label>
          <Form.Control
            type="url"
            value={cfg.link}
            onChange={(e) => set('link', e.target.value)}
            placeholder="https://..."
          />
        </Form.Group>
        <Row className="g-3">
          <Col md={4}>
            <Form.Label>Màu nền (trái)</Form.Label>
            <Form.Control type="color" value={cfg.bgFrom} onChange={(e) => set('bgFrom', e.target.value)} />
          </Col>
          <Col md={4}>
            <Form.Label>Màu nền (phải)</Form.Label>
            <Form.Control type="color" value={cfg.bgTo} onChange={(e) => set('bgTo', e.target.value)} />
          </Col>
          <Col md={4}>
            <Form.Label>Màu chữ</Form.Label>
            <Form.Control type="color" value={cfg.textColor} onChange={(e) => set('textColor', e.target.value)} />
          </Col>
        </Row>
        <Row className="g-3 mt-1">
          <Col md={6}>
            <Form.Label>Hướng chạy</Form.Label>
            <Form.Select value={cfg.direction} onChange={(e) => set('direction', e.target.value)}>
              <option value="left">Từ phải sang trái</option>
              <option value="right">Từ trái sang phải</option>
            </Form.Select>
          </Col>
          <Col md={6}>
            <Form.Label>Tốc độ: {cfg.speed}s / vòng</Form.Label>
            <Form.Range
              min={10}
              max={80}
              step={2}
              value={cfg.speed}
              onChange={(e) => set('speed', Number(e.target.value))}
            />
          </Col>
        </Row>
        <Row className="g-3 mt-1">
          <Col md={6}>
            <Form.Label>Thời gian chờ giữa các câu: {(cfg.pauseMs ?? 2000) / 1000}s</Form.Label>
            <Form.Range
              min={0}
              max={10000}
              step={500}
              value={cfg.pauseMs ?? 2000}
              onChange={(e) => set('pauseMs', Number(e.target.value))}
            />
          </Col>
        </Row>

        <div className="mt-4">
          <div className="small text-secondary mb-2">Xem trước</div>
          <div
            className="marquee-banner"
            style={{
              background: `linear-gradient(90deg, ${cfg.bgFrom}, ${cfg.bgTo})`,
              color: cfg.textColor,
              '--marquee-duration': `${cfg.speed}s`,
            }}
          >
            <div className="marquee-banner__track">
              <div
                className="marquee-banner__group"
                style={{
                  animationName: cfg.direction === 'right' ? 'marquee-once-rtl' : 'marquee-once-ltr',
                  animationIterationCount: 'infinite',
                }}
              >
                <span className="marquee-banner__item">
                  {(cfg.text || '').split(/\r?\n/).filter(Boolean)[0] || cfg.text}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Modal.Body>
      <Modal.Footer>
        <Button variant="outline-secondary" onClick={handleReset}>Mặc định</Button>
        <Button variant="secondary" onClick={onClose}>Huỷ</Button>
        <Button variant="primary" onClick={handleSave}>Lưu</Button>
      </Modal.Footer>
    </Modal>
  );
};

export default BannerEditModal;
